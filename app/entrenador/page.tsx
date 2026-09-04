import { redirect } from 'next/navigation'
import Link from 'next/link'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { asegurarSesionesDeHoy } from '@/lib/generarSesiones'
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

  const supabase = await crearClienteSupabaseServidor()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const usuarioId = user.id

  const sesiones = await asegurarSesionesDeHoy(supabase, usuarioId)

  const visiblesPorDefecto = sesiones.filter((s: any) => s.estado !== 'finalizada')
  const hayFinalizadosOcultos = !mostrarTodas && sesiones.length > visiblesPorDefecto.length
  const listaAMostrar = mostrarTodas ? sesiones : visiblesPorDefecto

  const { data: equiposComoSegundo } = await supabase
    .from('equipos')
    .select('id')
    .eq('entrenador_secundario_id', usuarioId)

  let sesionesComoSegundo: any[] = []
  if (equiposComoSegundo && equiposComoSegundo.length > 0) {
    const { fechaISO } = fechaHoyEnZonaClub()
    const idsYaVistos = new Set(sesiones.map((s: any) => s.id))

    const { data } = await supabase
      .from('sesiones')
      .select(`
        id, fecha_hora, duracion_minutos, estado, motivo_cancelacion, horario_recurrente_id,
        equipos ( nombre ),
        canchas ( nombre, pabellones ( nombre ) ),
        entrenador_real:perfiles!sesiones_entrenador_real_id_fkey ( nombre )
      `)
      .in('equipo_id', equiposComoSegundo.map((e) => e.id))
      .gte('fecha_hora', `${fechaISO}T00:00:00`)
      .lt('fecha_hora', `${fechaISO}T23:59:59`)
      .order('fecha_hora')

    const candidatas = (data ?? []).filter((s: any) => !idsYaVistos.has(s.id))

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

    const etiquetaTipo = sesion.horario_recurrente_id ? 'Planificado' : 'Puntual'

    let etiquetaRol: string
    if (esComoSegundo) {
      etiquetaRol = 'Segundo entrenador'
    } else if (sesion.equipos?.entrenador_principal_id === usuarioId) {
      etiquetaRol = 'Entrenador principal'
    } else if (sesion.equipos?.entrenador_secundario_id === usuarioId) {
      etiquetaRol = 'Segundo entrenador'
    } else {
      // No es ni principal ni segundo del equipo según su ficha, pero la
      // sesión está a su nombre (por horario recurrente asignado a un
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
