import type { PoolClient } from 'pg'
import type { PartidoCompeticion } from '@/lib/partidos/resultadosCompeticion'

/**
 * Columnas de un partido de la competición que comparten `obtenerPartidosCompeticion`
 * y la vista `web_publica_partidos_competicion` (feature #868): misma conversión en ambos.
 */
export type FilaPartidoCompeticion = {
  external_id: string
  competicion_id: string
  partido_id: string | null
  jornada: string | null
  fecha_hora: string | Date
  fecha_por_confirmar: boolean
  local_nombre: string
  local_club_id_externo: string | null
  visitante_nombre: string
  visitante_club_id_externo: string | null
  estado: string
  sets_local: number | null
  sets_visitante: number | null
  detalle_sets: { local: number; visitante: number }[] | null
}

export function mapearPartidoCompeticion(f: FilaPartidoCompeticion): PartidoCompeticion {
  return {
    id: f.external_id,
    competicionId: f.competicion_id,
    partidoId: f.partido_id,
    jornada: f.jornada,
    // ISO estricto: el formato de Postgres no lo entiende `new Date()` en todos los navegadores.
    fechaHora: new Date(f.fecha_hora).toISOString(),
    fechaPorConfirmar: f.fecha_por_confirmar,
    local: { nombre: f.local_nombre, clubIdExterno: f.local_club_id_externo },
    visitante: { nombre: f.visitante_nombre, clubIdExterno: f.visitante_club_id_externo },
    estado: f.estado,
    setsLocal: f.sets_local,
    setsVisitante: f.sets_visitante,
    detalleSets: f.detalle_sets,
  }
}

/** Todos los partidos guardados de una competición (feature #868), por fecha. */
export async function obtenerPartidosCompeticion(client: PoolClient, competicionId: string): Promise<PartidoCompeticion[]> {
  const { rows } = await client.query<FilaPartidoCompeticion>(
    `select pp.external_id, pp.competicion_id, pp.jornada, pp.fecha_hora, pp.fecha_por_confirmar,
            pp.local_nombre, pp.local_club_id_externo, pp.visitante_nombre, pp.visitante_club_id_externo,
            pp.estado, pp.sets_local, pp.sets_visitante, pp.detalle_sets,
            (select p.id from partidos p where p.competicion_id = pp.competicion_id and p.external_id = pp.external_id) as partido_id
       from partidos_competicion pp
      where pp.competicion_id = $1
      order by pp.fecha_hora asc`,
    [competicionId]
  )
  return rows.map(mapearPartidoCompeticion)
}
