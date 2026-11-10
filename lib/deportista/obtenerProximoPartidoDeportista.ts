import { conTransaccion } from '@/lib/db/conTransaccion'
import { sqlConvocadaEnPartido, sqlEstadoConvocatoria, type EstadoConvocatoria } from './convocatoria'
import { SQL_RIVAL_NO_DESCANSA } from '@/lib/partidos/descanso'

export type ProximoPartidoDeportista = {
  id: string
  eventoId: string
  rival: string
  esLocal: boolean
  fechaHora: string
  /**
   * Feature #689 (`partidos.fecha_por_confirmar`): la federación aún no lo ha
   * programado — `fechaHora` es solo la fecha de referencia de la jornada y
   * se muestra `TEXTO_FECHA_POR_CONFIRMAR` en su lugar. Opcional: `undefined`
   * equivale a `false`.
   */
  fechaPorConfirmar?: boolean
  duracionMinutos: number | null
  estado: string
  /** Feature #1066: equipo del partido, para llevar a su información desde el detalle. */
  equipoId?: string
  equipoNombre: string
  tipoLiga: string | null
  categoria: string | null
  /** Grupo de la competición sincronizada enlazada al partido (`competiciones.grupo`), si la hay — `null` en partidos manuales/amistosos. */
  competicionGrupo: string | null
  /** Tipo de competición del proveedor de la competición enlazada (issue #538, p. ej. "Federadas"/"Copa CAM" en FMVB, "Competiciones Nacionales" en RFEVB) — `null` en partidos manuales/amistosos o si el proveedor no distingue tipos. Ver `lib/clasificacionEquipos.ts#etiquetaTipoPartido`. */
  tipoCompeticion: string | null
  /** Número/código de jornada (`partidos.jornada`), si se conoce — issue #488. Texto libre en un partido manual, o el que dio el proveedor en uno sincronizado (`FixtureDTO.jornada`). */
  jornada: string | null
  lugar: string | null
  /** Dirección postal del pabellón rival (issue #438), solo si el partido es fuera y se conoce — independiente de `lugar` (nombre en texto libre). */
  direccion: string | null
  pabellonNombre: string | null
  pabellonDireccion: string | null
  canchaNombre: string | null
  /** `partidos.origen` — 'sincronizado' es el único caso con escudos reales disponibles (issue #460). */
  origen: string
  /** Id de club en el proveedor externo (`partidos.club_id_externo`/`rival_club_id_externo`), solo en partidos `origen = 'sincronizado'` — issue #460. */
  clubIdExterno: string | null
  rivalClubIdExterno: string | null
  /** `proveedores_competicion.code` de la competición enlazada (issue #505, `/api/escudos/[proveedor]/[clubIdExterno]`) — `null` sin competición enlazada, igual que `competicionGrupo`. */
  proveedorCode: string | null
  /** Feature #799: competición sincronizada enlazada (`partidos.competicion_id`), para el análisis del rival. Opcional: `undefined` equivale a `null` (partido de otra consulta o `datos.json` anterior). */
  competicionId?: string | null
  /** Feature #799: posición de nuestro equipo y del rival en la clasificación al comenzar el partido (`partidos.posicion_propia`/`posicion_rival`, ver `lib/partidos/posicionEquipo.ts`). */
  posicionPropia?: number | null
  posicionRival?: number | null
  /**
   * Respuesta de asistencia ya guardada por el propio deportista para este
   * partido (issue #437), si la hay — mismo criterio que
   * `obtenerProximoEntrenamientoDeportista`.
   */
  respuestaActual: { estado: 'confirmado' | 'rechazado'; motivo: string | null } | null
  /**
   * Feature #546: si el entrenador ha generado convocatoria, si quien mira
   * está dentro o fuera — `null` sin convocatoria o si quien mira no es
   * deportista del equipo (ver `lib/deportista/convocatoria.ts`). Fuera de
   * convocatoria no puede responder a la asistencia.
   */
  convocatoria: EstadoConvocatoria | null
}

const ESTADOS_EXCLUIDOS = ['cancelado', 'finalizado']

/**
 * Próximo partido no cancelado/finalizado (ni de descanso, rival «DESCANSA») de cualquiera de los equipos del
 * deportista (issue #432) — mismo criterio de consulta que
 * `app/entrenador/partido/page.tsx`, acotado por `equipo_id` en vez de
 * `entrenador_id` (un deportista no depende de quién entrena el partido).
 * `pabellonNombre`/`canchaNombre` solo se rellenan si el partido es en
 * casa; fuera, el lugar de referencia es `lugar` (texto libre).
 * `eventoId` nunca es `null` (a diferencia de
 * `obtenerProximoEntrenamientoDeportista`): `partidos.evento_id` es `NOT
 * NULL` desde su creación, así que "Avisar ausencia" (issue #436) nunca
 * necesita deshabilitarse por falta de evento materializado.
 * `tipoLiga`/`categoria` vienen de `equipos` (issue #436, tarjeta "Próximo
 * partido"); `competicionGrupo` solo existe si el partido está enlazado a
 * una competición sincronizada (`competiciones.grupo` vía
 * `partidos.competicion_id`) — `null` en partidos manuales/amistosos.
 * `proveedorCode` (issue #505) viaja igual, vía `proveedores_competicion.code`
 * de esa misma competición — lo necesita el llamante para construir
 * `/api/escudos/[proveedor]/[clubIdExterno]` (varios proveedores de escudo
 * desde la #505, ya no solo FMVB).
 *
 * Feature #580: `personaDeportistaId`, mismo criterio que en
 * `obtenerProximoEntrenamientoDeportista`.
 *
 * Feature #630: también cuenta un partido de otro equipo si la deportista
 * está en su convocatoria (convocatoria puntual entre equipos).
 */
export async function obtenerProximoPartidoDeportista(
  equipoIds: string[],
  usuarioId: string,
  personaDeportistaId?: string
): Promise<ProximoPartidoDeportista | null> {
  if (equipoIds.length === 0) return null

  return conTransaccion(async (client) => {
    const { rows } = await client.query(
      `select
         p.id, p.evento_id, p.rival, p.es_local, p.lugar, p.direccion, p.estado, p.jornada,
         p.origen, p.club_id_externo, p.rival_club_id_externo, p.fecha_por_confirmar,
         p.competicion_id, p.posicion_propia, p.posicion_rival,
         e.fecha_hora, e.duracion_minutos,
         eq.id as equipo_id, eq.nombre as equipo_nombre, eq.tipo_liga, eq.categoria,
         c.grupo as competicion_grupo, c.tipo_competicion,
         pc.code as proveedor_code,
         ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre, pa.direccion as pabellon_direccion,
         ${sqlEstadoConvocatoria('coalesce($3::uuid, (select persona_id from usuarios where id = $4))')} as convocatoria
       from partidos p
       join eventos e on e.id = p.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join competiciones c on c.id = p.competicion_id
       left join proveedores_competicion pc on pc.id = c.proveedor_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = pabellon_efectivo(e.cancha_id, e.pabellon_id)
       where (e.equipo_id = any($1::uuid[])
              or ${sqlConvocadaEnPartido('coalesce($3::uuid, (select persona_id from usuarios where id = $4))')})
         and e.fecha_hora >= now()
         and p.estado <> all($2::text[])
         and ${SQL_RIVAL_NO_DESCANSA}
       order by e.fecha_hora asc
       limit 1`,
      [equipoIds, ESTADOS_EXCLUIDOS, personaDeportistaId ?? null, usuarioId || null]
    )
    if (rows.length === 0) return null

    const p = rows[0]

    let respuestaActual: ProximoPartidoDeportista['respuestaActual'] = null
    if (usuarioId) {
      const { rows: respuestas } = await client.query(
        `select estado, motivo
           from asistencias_evento
          where evento_id = $1 and deportista_id = coalesce($3::uuid, (select persona_id from usuarios where id = $2))`,
        [p.evento_id, usuarioId, personaDeportistaId ?? null]
      )
      if (respuestas.length > 0 && respuestas[0].estado !== 'pendiente') {
        respuestaActual = { estado: respuestas[0].estado, motivo: respuestas[0].motivo }
      }
    }

    return {
      id: p.id,
      eventoId: p.evento_id,
      rival: p.rival,
      esLocal: p.es_local,
      fechaHora: p.fecha_hora,
      fechaPorConfirmar: p.fecha_por_confirmar,
      duracionMinutos: p.duracion_minutos,
      estado: p.estado,
      equipoId: p.equipo_id,
      equipoNombre: p.equipo_nombre,
      tipoLiga: p.tipo_liga,
      categoria: p.categoria,
      competicionGrupo: p.competicion_grupo,
      tipoCompeticion: p.tipo_competicion,
      jornada: p.jornada,
      lugar: p.lugar,
      direccion: p.direccion,
      pabellonNombre: p.es_local ? p.pabellon_nombre : null,
      pabellonDireccion: p.es_local ? p.pabellon_direccion : null,
      canchaNombre: p.es_local ? p.cancha_nombre : null,
      origen: p.origen,
      clubIdExterno: p.club_id_externo,
      rivalClubIdExterno: p.rival_club_id_externo,
      proveedorCode: p.proveedor_code,
      competicionId: p.competicion_id,
      posicionPropia: p.posicion_propia,
      posicionRival: p.posicion_rival,
      respuestaActual,
      convocatoria: p.convocatoria,
    }
  }, usuarioId)
}
