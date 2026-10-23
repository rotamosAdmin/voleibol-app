import type { PoolClient } from 'pg'

export type FilaIncidenciaSesion = { sesion_id: string; id: string; estado: string }

/** Incidencias de varias sesiones, de una vez (los cuadrantes y la ficha de equipo cuentan las abiertas). */
export async function obtenerIncidenciasDeSesiones(client: PoolClient, sesionIds: string[]): Promise<FilaIncidenciaSesion[]> {
  if (sesionIds.length === 0) return []
  const { rows } = await client.query<FilaIncidenciaSesion>(
    `select o.sesion_id, i.id, o.estado
       from incidencias i
       join operaciones o on o.id = i.operacion_id
      where o.sesion_id = any($1::uuid[])`,
    [sesionIds]
  )
  return rows
}

/** Ids de las incidencias de conflicto de horario de esas sesiones (las crea la base al generarlas o materializarlas). */
export async function obtenerConflictosDeSesiones(client: PoolClient, sesionIds: string[]): Promise<string[]> {
  if (sesionIds.length === 0) return []
  const { rows } = await client.query<{ id: string }>(
    `select i.id
       from incidencias i
       join operaciones o on o.id = i.operacion_id
      where o.sesion_id = any($1::uuid[]) and i.tipo = 'conflicto_horario'`,
    [sesionIds]
  )
  return rows.map((fila) => fila.id)
}
