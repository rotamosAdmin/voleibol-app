import type { PoolClient } from 'pg'
import { construirFechaHora, sumarDias } from '@/lib/zonaHoraria'

/*
 * Lecturas de Admin › Estadísticas. Los rangos `desde`/`hasta` son días en la
 * zona del club, ambos incluidos.
 */

export type FilaEstadistica = {
  entrenador_id: string
  nombre: string
  sesiones_esperadas: number
  sesiones_registradas: number
  balones_perdidos: number
  reasignaciones: number
}

export type BalonesPerdidosSesion = { balones_perdidos: number; tipo_liga: string | null }

export type BalonesNoDevueltosPartido = { balones_no_devueltos: number; tipo_liga: string | null }

/** `estadisticas_entrenadores()` recibe los días como `date`. */
export async function obtenerEstadisticasEntrenadores(
  client: PoolClient,
  { desde, hasta, tipoLiga }: { desde: string; hasta: string; tipoLiga: string | null }
): Promise<FilaEstadistica[]> {
  const { rows } = await client.query<FilaEstadistica>(
    `select entrenador_id, nombre,
            sesiones_esperadas::int as sesiones_esperadas,
            sesiones_registradas::int as sesiones_registradas,
            balones_perdidos::int as balones_perdidos,
            reasignaciones::int as reasignaciones
     from estadisticas_entrenadores($1, $2, $3)`,
    [desde, hasta, tipoLiga]
  )
  return rows
}

export async function contarIncidenciasAbiertas(client: PoolClient): Promise<number> {
  const { rows } = await client.query<{ total: number }>(`select count(*)::int as total from operaciones where tipo = 'incidencia' and estado = 'abierta'`)
  return rows[0]?.total ?? 0
}

export async function obtenerBalonesPerdidosSesiones(
  client: PoolClient,
  { zona, desde, hasta }: { zona: string; desde: string; hasta: string }
): Promise<BalonesPerdidosSesion[]> {
  const { rows } = await client.query<BalonesPerdidosSesion>(
    `select s.balones_perdidos, eq.tipo_liga
     from sesiones s
     join eventos e on e.id = s.evento_id
     join equipos eq on eq.id = e.equipo_id
     where e.fecha_hora >= $1 and e.fecha_hora < $2`,
    [construirFechaHora(zona, desde, '00:00'), construirFechaHora(zona, sumarDias(hasta, 1), '00:00')]
  )
  return rows
}

export async function obtenerBalonesNoDevueltosPartidos(
  client: PoolClient,
  { zona, desde, hasta }: { zona: string; desde: string; hasta: string }
): Promise<BalonesNoDevueltosPartido[]> {
  const { rows } = await client.query<BalonesNoDevueltosPartido>(
    `select p.balones_no_devueltos, eq.tipo_liga
     from partidos p
     join eventos e on e.id = p.evento_id
     join equipos eq on eq.id = e.equipo_id
     where e.fecha_hora >= $1 and e.fecha_hora < $2`,
    [construirFechaHora(zona, desde, '00:00'), construirFechaHora(zona, sumarDias(hasta, 1), '00:00')]
  )
  return rows
}
