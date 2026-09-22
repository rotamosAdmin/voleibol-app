import { redirect } from 'next/navigation'
import Link from 'next/link'
import { CalendarDays } from 'lucide-react'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { asegurarSesionesDeHoy } from '@/lib/generarSesiones'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { fechaHoyEnZonaClub, construirFechaHora } from '@/lib/zonaHoraria'
import { etiquetaMotivoCancelacion } from '@/lib/motivosCancelacion'
import { coloresTipoLiga } from '@/lib/clasificacionEquipos'
import { ETIQUETA_ESTADO_PARTIDO, TONO_ESTADO_PARTIDO } from '@/lib/estadosPartido'
import PageHeader from '@/components/ui/PageHeader'
import TrainingCard from '@/components/ui/TrainingCard'
import StatusBadge from '@/components/ui/StatusBadge'
import BotonDeshacerCancelacion from './BotonDeshacerCancelacion'
import BotonCancelarCuadrante from './cuadrante/BotonCancelarCuadrante'

function sumarDias(fechaISO: string, n: number): string {
  const d = new Date(`${fechaISO}T12:00:00`)
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}

const BADGE_ESTADO: Record<string, { texto: string; tono: 'exito' | 'advertencia' | 'error' | 'neutral' }> = {
  pendiente: { texto: 'Pendiente', tono: 'advertencia' },
  en_curso: { texto: 'En curso', tono: 'exito' },
  finalizada: { texto: 'Finalizado', tono: 'neutral' },
  cancelada: { texto: 'Cancelado', tono: 'error' },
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

  // Issue #347 (Fase 5 del análisis #239): los partidos de hoy del
  // entrenador se mezclan en la misma línea de tiempo que sus
  // entrenamientos — mismo criterio de ocultar "finalizado" por defecto que
  // ya aplica visiblesPorDefecto arriba.
  const partidosHoyRaw = await conTransaccion(async (client) => {
    const { rows } = await client.query(
      `select
         p.id, p.rival, p.es_local, p.lugar, p.jornada, p.competicion, p.estado,
         e.fecha_hora, eq.nombre as equipo_nombre, eq.tipo_liga as equipo_tipo_liga,
         ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre
       from partidos p
       join eventos e on e.id = p.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = ca.pabellon_id
       where p.entrenador_id = $1
         and e.fecha_hora >= $2 and e.fecha_hora < $3
       order by e.fecha_hora`,
      [usuarioId, construirFechaHora(fechaISO, '00:00'), construirFechaHora(sumarDias(fechaISO, 1), '00:00')]
    )
    return rows
  }, usuarioId)
  const partidosHoy = mostrarTodas ? partidosHoyRaw : partidosHoyRaw.filter((p: any) => p.estado !== 'finalizado')
  const hayOcultosHoy = hayFinalizadosOcultos || (!mostrarTodas && partidosHoyRaw.length > partidosHoy.length)
  const fechaLarga = new Date(`${fechaISO}T12:00:00`).toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Madrid',
  })
  const fechaCapitalizada = fechaLarga.charAt(0).toUpperCase() + fechaLarga.slice(1)

  const { equiposComoSegundo, sesionesComoSegundoRaw } = await conTransaccion(async (client) => {
    const { rows: equipos } = await client.query<{ id: string }>(
      'select id from equipos where entrenador_secundario_id = $1',
      [usuarioId]
    )

    if (equipos.length === 0) return { equiposComoSegundo: equipos, sesionesComoSegundoRaw: [] as any[] }

    const { rows } = await client.query(
      `select
         s.id, e.fecha_hora, e.duracion_minutos, s.estado, e.motivo_cancelacion, e.horario_planificado_id,
         h.fusionado_con_id as horario_fusionado_con_id,
         eq.nombre as equipo_nombre, eq.tipo_liga as equipo_tipo_liga,
         ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre,
         prp.nombre as entrenador_real_nombre
       from sesiones s
       join eventos e on e.id = s.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = ca.pabellon_id
       left join horarios_planificados h on h.id = e.horario_planificado_id
       left join usuarios pru on pru.id = s.entrenador_real_id
       left join personas prp on prp.id = pru.persona_id
       where e.equipo_id = any($1::uuid[])
         and e.fecha_hora >= $2 and e.fecha_hora < $3
       order by e.fecha_hora`,
      [equipos.map((e) => e.id), construirFechaHora(fechaISO, '00:00'), construirFechaHora(sumarDias(fechaISO, 1), '00:00')]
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
      horario_fusionado_con_id: fila.horario_fusionado_con_id,
      equipos: { nombre: fila.equipo_nombre, tipo_liga: fila.equipo_tipo_liga },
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

  // Issue #261: dos sesiones de hoy cuyo horario está fusionado (issue #259)
  // se presentan como una única tarjeta — se elige como "principal" la de
  // id menor (regla estable, no depende del orden de la consulta) y se le
  // añade el nombre de la cancha de la pareja para mostrar "Pista 1 + Pista 2".
  function agruparFusionadas(lista: any[]) {
    const resultado: any[] = []
    for (const s of lista) {
      const parejaId = s.horario_fusionado_con_id
      const pareja = parejaId ? lista.find((o: any) => o.horario_planificado_id === parejaId) : null
      if (pareja && s.id > pareja.id) continue // la pareja (id menor) ya la representa
      resultado.push(pareja ? { ...s, _canchaPareja: pareja.canchas?.nombre ?? null } : s)
    }
    return resultado
  }

  function tarjetaSesion(sesion: any, esComoSegundo = false) {
    const badge = BADGE_ESTADO[sesion.estado] ?? { texto: sesion.estado, tono: 'neutral' as const }
    const laHeCedido = !esComoSegundo && sesion.entrenador_asignado_id === usuarioId && sesion.entrenador_real_id !== usuarioId
    const laEstoyCubriendo = !esComoSegundo && sesion.entrenador_real_id === usuarioId && sesion.entrenador_asignado_id !== usuarioId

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

    const nombreEntrenadorReal = esComoSegundo
      ? sesion.entrenador_real?.nombre ?? '—'
      : sesion.entrenador_real?.nombre ?? sesion.entrenador_asignado?.nombre ?? '—'

    const cancelada = sesion.estado === 'cancelada'
    const finalizada = sesion.estado === 'finalizada'

    const inicio = new Date(sesion.fecha_hora)
    const horaInicio = inicio.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
    const fin = new Date(inicio.getTime() + (sesion.duracion_minutos ?? 90) * 60000)
    const horaFin = fin.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })

    const colorLiga = coloresTipoLiga(sesion.equipos?.tipo_liga ?? null)
    const canchaNombre = sesion._canchaPareja
      ? `${sesion.canchas?.nombre ?? ''} + ${sesion._canchaPareja}`
      : sesion.canchas?.nombre ?? null

    const notaExtra = (
      <>
        {esComoSegundo && (
          <p
            key="cedida"
            className="inline-block rounded-full px-2.5 py-0.5 text-xs"
            style={{ backgroundColor: '#F3F3F3', color: '#555' }}
          >
            Lleva: {sesion.entrenador_real?.nombre ?? '—'}
          </p>
        )}
        {laHeCedido && (
          <p
            key="reasignada"
            className="inline-block rounded-full px-2.5 py-0.5 text-xs"
            style={{ backgroundColor: '#FBF0CC', color: 'var(--dorado-texto)' }}
          >
            Reasignado a {sesion.entrenador_real?.nombre ?? 'otra persona'}
          </p>
        )}
        {laEstoyCubriendo && (
          <p
            key="cubriendo"
            className="inline-block rounded-full px-2.5 py-0.5 text-xs"
            style={{ backgroundColor: '#FBF0CC', color: 'var(--dorado-texto)' }}
          >
            Sustituyes a {sesion.entrenador_asignado?.nombre ?? 'otro entrenador'}
          </p>
        )}
        {etiquetaRol === 'Entrenador temporal' && !laHeCedido && !laEstoyCubriendo && (
          <p
            key="temporal"
            className="inline-block rounded-full px-2.5 py-0.5 text-xs"
            style={{ backgroundColor: '#F3F3F3', color: '#555' }}
          >
            Entrenador temporal
          </p>
        )}
      </>
    )

    const tarjeta = (
      <TrainingCard
        disposicion="lista"
        horaInicio={horaInicio}
        horaRango={`${horaInicio}–${horaFin}`}
        equipoNombre={sesion.equipos?.nombre ?? '—'}
        colorFondo={colorLiga.fondo}
        colorBorde={colorLiga.borde}
        pabellonNombre={sesion.canchas?.pabellones?.nombre ?? null}
        canchaNombre={canchaNombre}
        entrenadorEtiqueta={`Entrenador: ${nombreEntrenadorReal}`}
        esPuntual={!sesion.horario_planificado_id}
        cancelada={cancelada}
        motivoCancelacion={cancelada ? etiquetaMotivoCancelacion(sesion.motivo_cancelacion) : null}
        estadoBadge={<StatusBadge label={badge.texto} tono={badge.tono} solido />}
        contenidoExtra={
          esComoSegundo || laHeCedido || laEstoyCubriendo || etiquetaRol === 'Entrenador temporal' ? notaExtra : undefined
        }
        acciones={
          cancelada ? (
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
          ) : !finalizada ? (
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
          ) : undefined
        }
      />
    )

    if (cancelada) {
      return <div key={sesion.id}>{tarjeta}</div>
    }

    return (
      <Link key={sesion.id} href={`/entrenador/sesion/${sesion.id}`} className="block">
        {tarjeta}
      </Link>
    )
  }

  // Issue #347: un partido de hoy se muestra en la misma línea de tiempo que
  // los entrenamientos, con el mismo componente (`TrainingCard`) — mismo
  // criterio visual, pero llevando a `/entrenador/partido/[id]` en vez de a
  // `/entrenador/sesion/[id]`. Sin fusión (issue #259: exclusiva de
  // sesiones) ni bloque "como segundo entrenador" (un partido solo tiene un
  // entrenador, `partidos.entrenador_id`).
  function tarjetaPartido(partido: any) {
    const badge = {
      texto: ETIQUETA_ESTADO_PARTIDO[partido.estado] ?? partido.estado,
      tono: TONO_ESTADO_PARTIDO[partido.estado] ?? ('neutral' as const),
    }
    const cancelado = partido.estado === 'cancelado'
    const colorLiga = coloresTipoLiga(partido.equipo_tipo_liga)
    const hora = new Date(partido.fecha_hora).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
    const etiquetaPartido = [partido.jornada, partido.competicion].filter(Boolean).join(' · ') || 'Partido'

    const tarjeta = (
      <TrainingCard
        disposicion="lista"
        horaInicio={hora}
        horaRango={hora}
        equipoNombre={`${partido.equipo_nombre} vs ${partido.rival}`}
        colorFondo={colorLiga.fondo}
        colorBorde={colorLiga.borde}
        pabellonNombre={partido.es_local ? partido.pabellon_nombre : null}
        canchaNombre={partido.es_local ? partido.cancha_nombre : partido.lugar ?? 'Visitante'}
        entrenadorEtiqueta={etiquetaPartido}
        cancelada={cancelado}
        estadoBadge={<StatusBadge label={badge.texto} tono={badge.tono} solido />}
      />
    )

    if (cancelado) {
      return <div key={`partido-${partido.id}`}>{tarjeta}</div>
    }

    return (
      <Link key={`partido-${partido.id}`} href={`/entrenador/partido/${partido.id}`} className="block">
        {tarjeta}
      </Link>
    )
  }

  const listaAgrupada = agruparFusionadas(listaAMostrar)
  const sesionesComoSegundoAgrupadas = agruparFusionadas(sesionesComoSegundo)

  // Sesiones y partidos de hoy, en una única línea de tiempo ordenada por
  // hora — cada uno conserva su propio tipo para que el `map` de más abajo
  // sepa con qué función de tarjeta renderizarlo.
  const itemsHoy = [
    ...listaAgrupada.map((sesion: any) => ({ fechaHora: sesion.fecha_hora, nodo: tarjetaSesion(sesion) })),
    ...partidosHoy.map((partido: any) => ({ fechaHora: partido.fecha_hora, nodo: tarjetaPartido(partido) })),
  ].sort((a, b) => new Date(a.fechaHora).getTime() - new Date(b.fechaHora).getTime())

  if (listaAMostrar.length === 0 && partidosHoy.length === 0 && !mostrarSegundo) {
    return (
      <div className="px-4 py-8 md:py-12">
        <div className="mx-auto max-w-md">
          <PageHeader
            titulo="Hoy"
            subtitulo="Tus entrenamientos de hoy"
            tamanoTitulo="h1"
            icono={<CalendarDays size={44} className="text-club" aria-hidden="true" />}
            contenidoInferior={
              <p className="mt-2 flex items-center gap-1.5 text-sm text-text-secondary">
                <CalendarDays size={16} className="text-club" aria-hidden="true" />
                {fechaCapitalizada}
              </p>
            }
          />
          <div className="mt-10 text-center">
            <p className="mb-3 text-sm text-text-secondary">
              {mostrarTodas
                ? 'No tienes nada programado para hoy.'
                : 'No tienes nada pendiente hoy.'}
            </p>
            {hayOcultosHoy && (
              <Link href="/entrenador?todas=1" className="mb-2 block text-sm font-medium text-club underline">
                Ver todo lo de hoy
              </Link>
            )}
            {sesionesComoSegundoAgrupadas.length > 0 && (
              <Link href="/entrenador?segundo=1" className="text-sm font-medium text-club underline">
                Ver tus entrenamientos como segundo entrenador ({sesionesComoSegundoAgrupadas.length})
              </Link>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="px-4 py-8 md:py-12">
      <div className="mx-auto max-w-md">
        <PageHeader
          titulo="Hoy"
          subtitulo="Tus entrenamientos de hoy"
          tamanoTitulo="h1"
          icono={<CalendarDays size={44} className="text-club" aria-hidden="true" />}
          contenidoInferior={
            <p className="mt-2 flex items-center gap-1.5 text-sm text-text-secondary">
              <CalendarDays size={16} className="text-club" aria-hidden="true" />
              {fechaCapitalizada}
            </p>
          }
        />

        {itemsHoy.length > 0 && (
          <div className="mt-6 space-y-3">{itemsHoy.map((item) => item.nodo)}</div>
        )}

        {!mostrarTodas && hayOcultosHoy && (
          <Link
            href={`/entrenador?todas=1${mostrarSegundo ? '&segundo=1' : ''}`}
            className="mt-4 block text-center text-xs text-text-secondary hover:underline"
          >
            Ver todo lo de hoy (incluidos los finalizados)
          </Link>
        )}
        {mostrarTodas && (
          <Link href={`/entrenador${mostrarSegundo ? '?segundo=1' : ''}`} className="mt-4 block text-center text-xs text-text-secondary hover:underline">
            Ver solo pendientes
          </Link>
        )}

        {sesionesComoSegundoAgrupadas.length > 0 && !mostrarSegundo && (
          <Link
            href={`/entrenador?segundo=1${mostrarTodas ? '&todas=1' : ''}`}
            className="mt-6 block rounded-lg border border-dashed border-club py-3 text-center text-sm font-medium text-club hover:bg-white transition-colors"
          >
            Ver también tus entrenamientos como segundo entrenador ({sesionesComoSegundoAgrupadas.length})
          </Link>
        )}

        {mostrarSegundo && (
          <div className="mt-8">
            <p className="mb-1 font-display text-sm font-semibold uppercase tracking-wide text-ink">
              Como segundo entrenador
            </p>
            <p className="mb-3 text-xs text-text-secondary">
              Equipos donde ayudas o sustituyes al entrenador principal.
            </p>
            {sesionesComoSegundoAgrupadas.length === 0 ? (
              <p className="text-sm text-text-secondary">No hay nada que mostrar aquí hoy.</p>
            ) : (
              <div className="space-y-3">{sesionesComoSegundoAgrupadas.map((s) => tarjetaSesion(s, true))}</div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
