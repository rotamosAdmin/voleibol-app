import { conTransaccion } from '@/lib/db/conTransaccion'
import { asegurarSesionesDeHoy } from '@/lib/generarSesiones'
import { fechaHoyEnZonaClub, construirFechaHora, sumarDias } from '@/lib/zonaHoraria'
import { obtenerZonaClub } from '@/lib/club'
import { obtenerPartidosCalendarioPorIds, type PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'

export type PartidoHoyEntrenador = {
  id: string
  rival: string
  es_local: boolean
  lugar: string | null
  jornada: string | null
  competicion: string | null
  estado: string
  fecha_hora: string
  equipo_nombre: string
  equipo_tipo_liga: string | null
  cancha_nombre: string | null
  pabellon_nombre: string | null
  /** Feature #587: entrenador asignado (`partidos.entrenador_id`, el principal por defecto). */
  entrenador_id: string | null
  /** Feature #587: quién lo lleva tras una reasignación — `null` = el asignado. */
  entrenador_real_id: string | null
  entrenador_asignado_nombre: string | null
  entrenador_real_nombre: string | null
  /** Feature #599: es principal o segundo del equipo del partido — solo entonces puede ver/editar su convocatoria. */
  entrena_equipo: boolean
  /** Feature #799: posición de cada equipo al comenzar el partido. */
  posicion_propia: number | null
  posicion_rival: number | null
  /**
   * Feature #599: solo en partidos visitantes, los mismos datos que
   * `obtenerCalendarioPartidosDeportista` — para mostrar el resultado en la
   * fila y abrir el detalle de partido de Deportista tal cual, en vez de
   * `/entrenador/partido/[id]` (balones, que fuera de casa no aplican).
   */
  detalle?: PartidoCalendarioDeportista
}

export type SesionComoSegundoEntrenador = {
  id: string
  fecha_hora: string
  duracion_minutos: number | null
  estado: string
  motivo_cancelacion: string | null
  horario_planificado_id: string | null
  horario_fusionado_con_id: string | null
  horario_compartido_con_equipo: string | null
  equipos: { nombre: string; tipo_liga: string | null }
  canchas: { nombre: string | null; pabellones: { nombre: string | null } }
  entrenador_real: { nombre: string } | null
}

/** Fila plana de la consulta de sesiones "como segundo entrenador", antes de anidarla en `SesionComoSegundoEntrenador`. */
type FilaSesionComoSegundo = {
  id: string
  fecha_hora: string
  duracion_minutos: number | null
  estado: string
  motivo_cancelacion: string | null
  horario_planificado_id: string | null
  horario_fusionado_con_id: string | null
  horario_compartido_con_equipo: string | null
  equipo_nombre: string
  equipo_tipo_liga: string | null
  cancha_nombre: string | null
  pabellon_nombre: string | null
  entrenador_real_nombre: string | null
}

export type EventosHoyEntrenador = {
  /** Sesiones de hoy donde el usuario es entrenador asignado o real (`asegurarSesionesDeHoy`, ya materializa lo que falte). */
  sesiones: Awaited<ReturnType<typeof asegurarSesionesDeHoy>>
  /** Partidos de hoy donde es el entrenador asignado o quien lo lleva tras una reasignación (feature #587), sin filtrar por estado. */
  partidosHoy: PartidoHoyEntrenador[]
  /** Sesiones de hoy de equipos donde es entrenador secundario, excluidas las ya presentes en `sesiones`. */
  sesionesComoSegundo: SesionComoSegundoEntrenador[]
  /** Feature #587: partidos de hoy de equipos donde es entrenador secundario, excluidos los ya presentes en `partidosHoy`. */
  partidosComoSegundo: PartidoHoyEntrenador[]
}

const COLUMNAS_PARTIDO_HOY = `
  p.id, p.rival, p.es_local, p.lugar, p.jornada, p.competicion, p.estado, p.posicion_propia, p.posicion_rival,
  e.fecha_hora, eq.nombre as equipo_nombre, eq.tipo_liga as equipo_tipo_liga,
  ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre,
  p.entrenador_id, p.entrenador_real_id,
  asp.nombre as entrenador_asignado_nombre, rlp.nombre as entrenador_real_nombre,
  coalesce(eq.entrenador_principal_id = $1 or eq.entrenador_secundario_id = $1, false) as entrena_equipo`

const JOINS_PARTIDO_HOY = `
  from partidos p
  join eventos e on e.id = p.evento_id
  join equipos eq on eq.id = e.equipo_id
  left join canchas ca on ca.id = e.cancha_id
  left join pabellones pa on pa.id = pabellon_efectivo(e.cancha_id, e.pabellon_id)
  left join usuarios asu on asu.id = p.entrenador_id
  left join personas asp on asp.id = asu.persona_id
  left join usuarios rlu on rlu.id = p.entrenador_real_id
  left join personas rlp on rlp.id = rlu.persona_id`

/**
 * Entrenamientos y partidos de hoy del entrenador (issue #508, `getTodayEvents`)
 * — bundle único que reemplaza las tres consultas que antes vivían inline en
 * `app/entrenador/page.tsx` (partidos de hoy y sesiones "como segundo
 * entrenador"), reutilizando `asegurarSesionesDeHoy` sin tocarla (ya cubría
 * la parte de entrenamientos propios antes de esta issue). El filtrado por
 * `mostrarTodas`/finalizados sigue siendo responsabilidad de la pantalla.
 */
export async function obtenerEventosHoyEntrenador(usuarioId: string): Promise<EventosHoyEntrenador> {
  const sesiones = await asegurarSesionesDeHoy(usuarioId)
  const zona = await obtenerZonaClub()
  const { fechaISO } = fechaHoyEnZonaClub(zona)
  const inicioHoy = construirFechaHora(zona, fechaISO, '00:00')
  const inicioManana = construirFechaHora(zona, sumarDias(fechaISO, 1), '00:00')

  const partidosHoy = await conTransaccion(async (client) => {
    // Feature #587: mismo criterio que las sesiones (asignado o real) — el
    // asignado lo sigue viendo tras cederlo ("Reasignado a X").
    const { rows } = await client.query<PartidoHoyEntrenador>(
      `select ${COLUMNAS_PARTIDO_HOY}
       ${JOINS_PARTIDO_HOY}
       where (p.entrenador_id = $1 or p.entrenador_real_id = $1)
         and e.fecha_hora >= $2 and e.fecha_hora < $3
         and not p.fecha_por_confirmar
       order by e.fecha_hora`,
      [usuarioId, inicioHoy, inicioManana]
    )
    return rows
  }, usuarioId)

  // Feature #587: como segundo entrenador ve los partidos de sus equipos
  // igual que los entrenamientos (solo consulta, tras `?segundo=1`).
  const partidosComoSegundo = await conTransaccion(async (client) => {
    const { rows } = await client.query<PartidoHoyEntrenador>(
      `select ${COLUMNAS_PARTIDO_HOY}
       ${JOINS_PARTIDO_HOY}
       where eq.entrenador_secundario_id = $1
         and p.entrenador_id is distinct from $1 and p.entrenador_real_id is distinct from $1
         and e.fecha_hora >= $2 and e.fecha_hora < $3
         and not p.fecha_por_confirmar
       order by e.fecha_hora`,
      [usuarioId, inicioHoy, inicioManana]
    )
    return rows
  }, usuarioId)

  const { equiposComoSegundo, sesionesComoSegundoRaw } = await conTransaccion(async (client) => {
    const { rows: equipos } = await client.query<{ id: string }>(
      'select id from equipos where entrenador_secundario_id = $1',
      [usuarioId]
    )

    if (equipos.length === 0) return { equiposComoSegundo: equipos, sesionesComoSegundoRaw: [] as FilaSesionComoSegundo[] }

    const { rows } = await client.query<FilaSesionComoSegundo>(
      `select
         s.id, e.fecha_hora, e.duracion_minutos, s.estado, e.motivo_cancelacion, e.horario_planificado_id,
         h.fusionado_con_id as horario_fusionado_con_id,
         eqc.nombre as horario_compartido_con_equipo,
         eq.nombre as equipo_nombre, eq.tipo_liga as equipo_tipo_liga,
         ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre,
         prp.nombre as entrenador_real_nombre
       from sesiones s
       join eventos e on e.id = s.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = pabellon_efectivo(e.cancha_id, e.pabellon_id)
       left join horarios_planificados h on h.id = e.horario_planificado_id
       left join horarios_planificados hc on hc.id = h.compartido_con_id
       left join equipos eqc on eqc.id = hc.equipo_id
       left join usuarios pru on pru.id = s.entrenador_real_id
       left join personas prp on prp.id = pru.persona_id
       where e.equipo_id = any($1::uuid[])
         and e.fecha_hora >= $2 and e.fecha_hora < $3
       order by e.fecha_hora`,
      [equipos.map((e) => e.id), inicioHoy, inicioManana]
    )
    return { equiposComoSegundo: equipos, sesionesComoSegundoRaw: rows }
  }, usuarioId)

  let sesionesComoSegundo: SesionComoSegundoEntrenador[] = []
  if (equiposComoSegundo.length > 0) {
    const idsYaVistos = new Set(sesiones.map((s) => s.id))

    const data: SesionComoSegundoEntrenador[] = sesionesComoSegundoRaw.map((fila) => ({
      id: fila.id,
      fecha_hora: fila.fecha_hora,
      duracion_minutos: fila.duracion_minutos,
      estado: fila.estado,
      motivo_cancelacion: fila.motivo_cancelacion,
      horario_planificado_id: fila.horario_planificado_id,
      horario_fusionado_con_id: fila.horario_fusionado_con_id,
      horario_compartido_con_equipo: fila.horario_compartido_con_equipo,
      equipos: { nombre: fila.equipo_nombre, tipo_liga: fila.equipo_tipo_liga },
      canchas: { nombre: fila.cancha_nombre, pabellones: { nombre: fila.pabellon_nombre } },
      entrenador_real: fila.entrenador_real_nombre ? { nombre: fila.entrenador_real_nombre } : null,
    }))

    const candidatas = data.filter((s) => !idsYaVistos.has(s.id))

    // Igual que en asegurarSesionesDeHoy(): una cancelada solo se sigue
    // mostrando (con opción de deshacer) mientras nadie más haya ocupado ya
    // el hueco.
    const canceladas = candidatas.filter((s) => s.estado === 'cancelada')
    const huecoLibrePorSesion = new Map<string, boolean>()
    if (canceladas.length > 0) {
      // Secuencial (no Promise.all): una única conexión `pg` no admite
      // consultas concurrentes sobre el mismo `client`.
      await conTransaccion(async (client) => {
        for (const s of canceladas) {
          const { rows } = await client.query<{ sigue_en_conflicto: boolean }>(
            'select sesion_sigue_en_conflicto($1) as sigue_en_conflicto',
            [s.id]
          )
          huecoLibrePorSesion.set(s.id, !rows[0]?.sigue_en_conflicto)
        }
      }, usuarioId)
    }

    sesionesComoSegundo = candidatas.filter((s) => s.estado !== 'cancelada' || huecoLibrePorSesion.get(s.id))
  }

  // Feature #599: detalle de los partidos visitantes (propios y como segundo).
  const idsVisitantes = [...partidosHoy, ...partidosComoSegundo].filter((p) => !p.es_local).map((p) => p.id)
  if (idsVisitantes.length > 0) {
    const detalles = await conTransaccion((client) => obtenerPartidosCalendarioPorIds(client, idsVisitantes, usuarioId), usuarioId)
    const detallePorId = new Map(detalles.map((d) => [d.id, d]))
    for (const p of [...partidosHoy, ...partidosComoSegundo]) {
      const detalle = detallePorId.get(p.id)
      if (detalle) p.detalle = detalle
    }
  }

  return { sesiones, partidosHoy, sesionesComoSegundo, partidosComoSegundo }
}
