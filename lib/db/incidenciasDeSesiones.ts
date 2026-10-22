import type { PoolClient } from 'pg'

export type FilaIncidenciaSesion = { sesion_id: string; id: string; estado: string }

/** Incidencias de varias sesiones, de una vez (los cuadrantes y la ficha de equipo cuentan las abiertas). */
export async function obtenerIncidenciasDeSesiones(client: PoolClient, sesionIds: string[]): Promise<FilaIncidenciaSesion[]> {
  if (sesionIds.length === 0) return []
  const { rows } = await client.query<FilaIncidenciaSesion>('select sesion_id, id, estado from incidencias where sesion_id = any($1::uuid[])', [
    sesionIds,
  ])
  return rows
}
