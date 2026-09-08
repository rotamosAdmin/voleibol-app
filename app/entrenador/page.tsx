import { redirect } from 'next/navigation'
import Link from 'next/link'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { asegurarSesionesDeHoy } from '@/lib/generarSesiones'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { etiquetaMotivoCancelacion } from '@/lib/motivosCancelacion'
import BotonDeshacerCancelacion from './BotonDeshacerCancelacion'
import BotonCancelarCuadrante from './cuadrante/BotonCancelarCuadrante'

const ETIQUETA_ESTADO: Record<string, { texto: string; clase: string }> = {
  pendiente: { texto: 'Pendiente', clase: 'bg-[var(--verde-claro)] text-[var(--verde-oscuro)]' },
  en_curso: { texto: 'En curso', clase: 'bg-[var(--verde-oscuro)] text-white' },
  finalizada: { texto: 'Finalizado', clase: 'bg-gray-100 text-gray-500' },
  cancelada: { texto: 'Cancelado', clase: 'bg-red-50 text-[var(--rojo)]' },
}

const COLOR_ROL: Record<string, string> = {
  'Entrenador principal': 'text-[var(--verde-oscuro)]',
  'Segundo entrenador': 'text-[var(--dorado-texto)]',
  'Entrenador temporal': 'text-[var(--tinta)]',
}

export default async function PaginaEntrenador({
  searchParams,
}: {
  searchParams: Promise<{ todas?: string; segundo?: string }>
}) {
  const sp = await searchParams
  const mostrarTodas = sp.todas === '1'
  const mostrarSegundo = sp.segundo === '1'

  // supabase (SDK) se conserva solo para la RPC sesion_sigue_en_conflicto de
  // más abajo — fuera de alcance de la 120.2, que solo migra la resolución
  // de identidad.
  const supabase = await crearClienteSupabaseServidor()
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const sesiones = await asegurarSesionesDeHoy(usuarioId)

  const visiblesPorDefecto = sesiones.filter((s: any) => s.estado !== 'finalizada')
  const hayFinalizadosOcultos = !mostrarTodas && sesiones.length > visiblesPorDefecto.length
  const listaAMostrar = mostrarTodas ? sesiones : visiblesPorDefecto

  const { fechaISO } = fechaHoyEnZonaClub()
  const { equiposComoSegundo, sesionesComoSegundoRaw } = await conTransaccion(async (client) => {
    const { rows: equipos } = await client.query<{ id: string }>(
      'select id from equipos where entrenador_secundario_id = $1',
      [usuarioId]
    )

    if (equipos.length === 0) return { equiposComoSegundo: equipos, sesionesComoSegundoRaw: [] as any[] }

    const { rows } = await client.query(
      `select
         s.id, s.fecha_hora, s.duracion_minutos, s.estado, s.motivo_cancelacion, s.horario_planificado_id,
         eq.nombre as equipo_nombre,
         ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre,
         pr.nombre as entrenador_real_nombre
       from sesiones s
       join equipos eq on eq.id = s.equipo_id
       left join canchas ca on ca.id = s.cancha_id
       left join pabellones pa on pa.id = ca.pabellon_id
       left join perfiles pr on pr.id = s.entrenador_real_id
       where s.equipo_id = any($1::uuid[])
         and s.fecha_hora >= $2 and s.fecha_hora < $3
       order by s.fecha_hora`,
      [equipos.map((e) => e.id), `${fechaISO}T00:00:00`, `${fechaISO}T23:59:59`]
    )
    return { equiposComoSegundo: equipos, sesionesComoSegundoRaw: rows }
  }, usuarioId)

  let sesionesComoSegundo: any[] = []
  if (equiposComoSegundo.length > 0) {
    const idsYaVistos = new Set(sesiones.map((s: any) => s.id))

    const data = sesionesComoSegundoRaw.map((fila: any) => ({
      id: fila.id,
      fecha_hora: fila.fecha_hora,
      duracion_minutos: fila.duracion_minutos,
      estado: fila.estado,
      motivo_cancelacion: fila.motivo_cancelacion,
      horario_planificado_id: fila.horario_planificado_id,
      equipos: { nombre: fila.equipo_nombre },
      canchas: { nombre: fila.cancha_nombre, pabellones: { nombre: fila.pabellon_nombre } },
      entrenador_real: fila.entrenador_real_nombre ? { nombre: fila.entrenador_real_nombre } : null,
    }))

    const candidatas = data.filter((s: any) => !idsYaVistos.has(s.id))

    // Igual que en asegurarSesionesDeHoy(): una cancelada solo se sigue
    // mostrando (con opción de deshacer) mientras nadie más haya ocupado ya
    // el hueco.
    const canceladas = candidatas.filter((s: any) => s.estado === 'cancelada')
    const huecoLibrePorSesion = new Map<string, boolean>()
    await Promise.all(
      canceladas.map(async (s: any) => {
        const { data: sigueEnConflicto } = await supabase.rpc('sesion_sigue_en_conflicto', { p_sesion_id: s.id })
        huecoLibrePorSesion.set(s.id, !sigueEnConflicto)
      })
    )

    sesionesComoSegundo = candidatas.filter((s: any) => s.estado !== 'cancelada' || huecoLibrePorSesion.get(s.id))
    if (!mostrarTodas) {
      sesionesComoSegundo = sesionesComoSegundo.filter((s: any) => s.estado !== 'finalizada')
    }
  }

  function tarjetaSesion(sesion: any, esComoSegundo = false) {
    const etiqueta = ETIQUETA_ESTADO[sesion.estado] ?? { texto: sesion.estado, clase: 'text-gray-500' }
    const laHeCedido = !esComoSegundo && sesion.entrenador_asignado_id === usuarioId && sesion.entrenador_real_id !== usuarioId
    const laEstoyCubriendo = !esComoSegundo && sesion.entrenador_real_id === usuarioId && sesion.entrenador_asignado_id !== usuarioId

    const etiquetaTipo = sesion.horario_planificado_id ? 'Planificado' : 'Puntual'

    let etiquetaRol: string
    if (esComoSegundo) {
      etiquetaRol = 'Segundo entrenador'
    } else if (sesion.equipos?.entrenador_principal_id === usuarioId) {
      etiquetaRol = 'Entrenador principal'
    } else if (sesion.equipos?.entrenador_secundario_id === usuarioId) {
      etiquetaRol = 'Segundo entrenador'
    } else {
      // No es ni principal ni segundo del equipo según su ficha, pero la
      // sesión está a su nombre (por horario planificado asignado a un
      // tercero, un puntual creado para un equipo que no es suyo, o una
      // reasignación) — es un entrenador temporal para esta sesión.
      etiquetaRol = 'Entrenador temporal'
    }

    const cancelada = sesion.estado === 'cancelada'
    const finalizada = sesion.estado === 'finalizada'

    const contenido = (
      <>
        <div className="flex justify-between items-start gap-2">
          <div className="min-w-0">
            <p className="font-display font-semibold uppercase tracking-wide text-[15px] text-[var(--tinta)]">
              {sesion.equipos?.nombre ?? '—'}
            </p>
            <p className={`text-[11px] font-medium mt-0.5 ${COLOR_ROL[etiquetaRol]}`}>
              {etiquetaRol}
            </p>
          </div>
          <div className="text-right shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium rounded-full px-2.5 py-0.5 ${etiqueta.clase} ${sesion.estado === 'en_curso' ? 'animate-pulse' : ''}`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-current" />
              {etiqueta.texto}
            </span>
            <p className="text-[11px] text-gray-400 mt-1">{etiquetaTipo}</p>
          </div>
        </div>
        <p className="text-xs text-gray-500 mt-2">
          {new Date(sesion.fecha_hora).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })}
          {'  ·  '}
          {sesion.canchas?.pabellones?.nombre} {sesion.canchas?.nombre ? `· ${sesion.canchas.nombre}` : ''}
        </p>

        {cancelada && (
          <p className="text-xs text-gray-500 mt-2">
            Motivo: {etiquetaMotivoCancelacion(sesion.motivo_cancelacion)}
          </p>
        )}

        {esComoSegundo && (
          <p
            className="text-xs rounded-full px-2.5 py-0.5 mt-2 inline-block"
            style={{ backgroundColor: '#F3F3F3', color: '#555' }}
          >
            Lleva: {sesion.entrenador_real?.nombre ?? '—'}
          </p>
        )}
        {laHeCedido && (
          <p
            className="text-xs rounded-full px-2.5 py-0.5 mt-2 inline-block"
            style={{ backgroundColor: '#FBF0CC', color: 'var(--dorado-texto)' }}
          >
            Reasignado a {sesion.entrenador_real?.nombre ?? 'otra persona'}
          </p>
        )}
        {laEstoyCubriendo && (
          <p
            className="text-xs rounded-full px-2.5 py-0.5 mt-2 inline-block"
            style={{ backgroundColor: '#FBF0CC', color: 'var(--dorado-texto)' }}
          >
            Sustituyes a {sesion.entrenador_asignado?.nombre ?? 'otro entrenador'}
          </p>
        )}
      </>
    )

    if (cancelada) {
      return (
        <div
          key={sesion.id}
          className="bg-white rounded-xl p-4 border border-[#DCEAD1] shadow-sm"
        >
          {contenido}
          <div className="border-t border-[#EFF5EA] mt-3 pt-3">
            <BotonDeshacerCancelacion
              sesionId={sesion.id}
              contexto={{
                equipoNombre: sesion.equipos?.nombre ?? '—',
                pabellonNombre: sesion.canchas?.pabellones?.nombre ?? null,
                canchaNombre: sesion.canchas?.nombre ?? null,
                fechaHora: sesion.fecha_hora,
                duracionMinutos: sesion.duracion_minutos ?? null,
              }}
            />
          </div>
        </div>
      )
    }

    return (
      <div
        key={sesion.id}
        className="bg-white rounded-xl p-4 border border-[#DCEAD1] shadow-sm hover:shadow-md hover:border-[var(--verde)] transition-all"
      >
        <Link href={`/entrenador/sesion/${sesion.id}`} className="block">
          {contenido}
        </Link>
        {!finalizada && (
          <div className="border-t border-[#EFF5EA] mt-3 pt-3 flex justify-end">
            <BotonCancelarCuadrante
              objetivo={{ modo: 'sesion', sesionId: sesion.id }}
              contexto={{
                equipoNombre: sesion.equipos?.nombre ?? '—',
                pabellonNombre: sesion.canchas?.pabellones?.nombre ?? null,
                canchaNombre: sesion.canchas?.nombre ?? null,
                fechaHora: sesion.fecha_hora,
                duracionMinutos: sesion.duracion_minutos ?? null,
              }}
            />
          </div>
        )}
      </div>
    )
  }

  if (listaAMostrar.length === 0 && !mostrarSegundo) {
    return (
      <div className="flex items-center justify-center px-4 py-20">
        <div className="text-center max-w-sm">
          <p className="text-sm text-gray-600 mb-3">
            {mostrarTodas
              ? 'No tienes ningún entrenamiento programado para hoy.'
              : 'No tienes entrenamientos pendientes hoy.'}
          </p>
          {hayFinalizadosOcultos && (
            <Link href="/entrenador?todas=1" className="text-sm font-medium text-[var(--verde-oscuro)] underline block mb-2">
              Ver todos los entrenamientos de hoy
            </Link>
          )}
          {sesionesComoSegundo.length > 0 && (
            <Link href="/entrenador?segundo=1" className="text-sm font-medium text-[var(--verde-oscuro)] underline">
              Ver tus entrenamientos como segundo entrenador ({sesionesComoSegundo.length})
            </Link>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="px-4 py-8 md:py-12">
      <div className="max-w-md mx-auto">
        {listaAMostrar.length > 0 && (
          <>
            <h1 className="font-display text-xl font-semibold uppercase tracking-wide text-[var(--tinta)] mb-1">
              Tus entrenamientos de hoy
            </h1>
            <p className="text-sm text-gray-500 mb-6">Elige cuál vas a registrar</p>
            <div className="space-y-3">{listaAMostrar.map((s) => tarjetaSesion(s))}</div>
          </>
        )}

        {!mostrarTodas && hayFinalizadosOcultos && (
          <Link
            href={`/entrenador?todas=1${mostrarSegundo ? '&segundo=1' : ''}`}
            className="block text-center text-xs text-gray-500 mt-4 hover:underline"
          >
            Ver todos los entrenamientos de hoy (incluidos los finalizados)
          </Link>
        )}
        {mostrarTodas && (
          <Link href={`/entrenador${mostrarSegundo ? '?segundo=1' : ''}`} className="block text-center text-xs text-gray-500 mt-4 hover:underline">
            Ver solo pendientes
          </Link>
        )}

        {sesionesComoSegundo.length > 0 && !mostrarSegundo && (
          <Link
            href={`/entrenador?segundo=1${mostrarTodas ? '&todas=1' : ''}`}
            className="block text-center text-sm font-medium rounded-xl py-3 mt-6 border border-dashed border-[var(--verde)] text-[var(--verde-oscuro)] hover:bg-white transition-colors"
          >
            Ver también tus entrenamientos como segundo entrenador ({sesionesComoSegundo.length})
          </Link>
        )}

        {mostrarSegundo && (
          <div className="mt-8">
            <p className="font-display font-semibold uppercase tracking-wide text-sm text-[var(--tinta)] mb-1">
              Como segundo entrenador
            </p>
            <p className="text-xs text-gray-500 mb-3">
              Equipos donde ayudas o sustituyes al entrenador principal.
            </p>
            {sesionesComoSegundo.length === 0 ? (
              <p className="text-sm text-gray-400">No hay nada que mostrar aquí hoy.</p>
            ) : (
              <div className="space-y-3">{sesionesComoSegundo.map((s) => tarjetaSesion(s, true))}</div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
