import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { UUID } from './obtenerMisEquiposEntrenador'

export type DeportistaConvocatoria = {
  personaId: string
  nombre: string
  /** Marcada en la lista: convocada, o — si aún no hay convocatoria — ya ha confirmado asistencia. */
  convocada: boolean
  /** Respuesta de asistencia actual, si ha respondido. */
  respuesta: 'confirmado' | 'rechazado' | null
}

export type ConvocatoriaPartido = {
  /** `true` si el entrenador ya la generó (`partidos.convocatoria_generada_en`). */
  generada: boolean
  deportistas: DeportistaConvocatoria[]
}

export type ResultadoGuardarConvocatoria = { ok: true } | { ok: false; error: string }

const ESTADOS_NO_CONVOCABLES = ['cancelado', 'finalizado']

/**
 * Convocatoria de un partido para el detalle de "Próximos partidos" del
 * dashboard de Entrenador (feature #546): el roster activo del equipo con
 * la casilla de cada deportista. Si todavía no hay convocatoria, salen
 * marcadas las que ya confirmaron asistencia (decisión de la issue: el
 * entrenador puede desconvocarlas y se asume que las avisa él).
 *
 * `null` si el partido no es de un equipo del entrenador (principal o
 * segundo, mismo criterio que `obtenerAsistenciaEventoEntrenador`) — un id
 * mal formado se trata igual, para no hacer fallar el cast a uuid.
 */
export async function obtenerConvocatoriaPartidoEntrenador(usuarioId: string, partidoId: string): Promise<ConvocatoriaPartido | null> {
  if (!UUID.test(partidoId)) return null

  return conTransaccion(async (client) => {
    const partido = await partidoDelEntrenador(client, usuarioId, partidoId)
    if (!partido) return null

    const { rows } = await client.query<{
      persona_id: string
      nombre: string
      convocada: boolean
      respuesta: 'confirmado' | 'rechazado' | 'pendiente' | null
    }>(
      `select ed.persona_id, pe.nombre, a.estado as respuesta,
              exists (select 1 from convocatorias_partido cp
                       where cp.partido_id = $2 and cp.deportista_id = ed.persona_id) as convocada
         from equipo_deportistas ed
         join personas pe on pe.id = ed.persona_id
         left join asistencias_evento a on a.evento_id = $3 and a.deportista_id = ed.persona_id
        where ed.equipo_id = $1 and ed.fecha_baja is null
        order by pe.nombre`,
      [partido.equipoId, partidoId, partido.eventoId]
    )

    return {
      generada: partido.generada,
      deportistas: rows.map((r) => {
        const respuesta = r.respuesta === 'confirmado' || r.respuesta === 'rechazado' ? r.respuesta : null
        return {
          personaId: r.persona_id,
          nombre: r.nombre,
          convocada: partido.generada ? r.convocada : respuesta === 'confirmado',
          respuesta,
        }
      }),
    }
  }, usuarioId)
}

/**
 * Genera o edita la convocatoria de un partido (feature #546). Sustituye la
 * lista completa de convocadas y borra, en la misma transacción, la
 * respuesta de asistencia de quien queda fuera (decisión de la issue: si se
 * la vuelve a convocar, responde de nuevo). No hay forma de anularla: una vez
 * generada, solo se edita.
 *
 * Solo partidos futuros, no cancelados ni finalizados, de un equipo del
 * entrenador; todas las `personaIds` deben tener alta activa en ese equipo.
 */
export async function guardarConvocatoriaPartido(
  usuarioId: string,
  partidoId: string,
  personaIds: string[]
): Promise<ResultadoGuardarConvocatoria> {
  if (!UUID.test(partidoId) || !personaIds.every((id) => UUID.test(id))) {
    return { ok: false, error: 'Datos de convocatoria no válidos' }
  }
  const convocadas = [...new Set(personaIds)]

  return conTransaccion(async (client) => {
    const partido = await partidoDelEntrenador(client, usuarioId, partidoId)
    if (!partido) return { ok: false as const, error: 'No puedes convocar en este partido' }
    if (ESTADOS_NO_CONVOCABLES.includes(partido.estado) || !partido.futuro) {
      return { ok: false as const, error: 'Solo se puede convocar en un partido próximo' }
    }

    const { rows: delEquipo } = await client.query<{ persona_id: string }>(
      `select persona_id from equipo_deportistas
        where equipo_id = $1 and fecha_baja is null and persona_id = any($2::uuid[])`,
      [partido.equipoId, convocadas]
    )
    if (delEquipo.length !== convocadas.length) {
      return { ok: false as const, error: 'Solo se puede convocar a deportistas del equipo' }
    }

    await client.query(
      `update partidos set convocatoria_generada_en = now(), convocatoria_generada_por = $2 where id = $1`,
      [partidoId, usuarioId]
    )
    await client.query(`delete from convocatorias_partido where partido_id = $1`, [partidoId])
    await client.query(
      `insert into convocatorias_partido (partido_id, deportista_id)
       select $1, unnest($2::uuid[])`,
      [partidoId, convocadas]
    )
    await client.query(
      `delete from asistencias_evento
        where evento_id = $1 and deportista_id <> all($2::uuid[])`,
      [partido.eventoId, convocadas]
    )

    return { ok: true as const }
  }, usuarioId)
}

async function partidoDelEntrenador(
  client: PoolClient,
  usuarioId: string,
  partidoId: string
): Promise<{ equipoId: string; eventoId: string; estado: string; futuro: boolean; generada: boolean } | null> {
  const { rows } = await client.query<{
    equipo_id: string
    evento_id: string
    estado: string
    futuro: boolean
    generada: boolean
  }>(
    `select e.equipo_id, p.evento_id, p.estado, e.fecha_hora >= now() as futuro,
            p.convocatoria_generada_en is not null as generada
       from partidos p
       join eventos e on e.id = p.evento_id
       join equipos eq on eq.id = e.equipo_id
      where p.id = $1 and (eq.entrenador_principal_id = $2 or eq.entrenador_secundario_id = $2)`,
    [partidoId, usuarioId]
  )
  const fila = rows[0]
  if (!fila) return null
  return { equipoId: fila.equipo_id, eventoId: fila.evento_id, estado: fila.estado, futuro: fila.futuro, generada: fila.generada }
}
