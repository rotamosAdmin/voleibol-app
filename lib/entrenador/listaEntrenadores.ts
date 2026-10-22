import type { PoolClient } from 'pg'

export type EntrenadorOpcion = { id: string; nombre: string }

/**
 * Entrenadores activos del club, para los selectores de reasignación y los
 * filtros del cuadrante. `entrenadores_activos()` (SECURITY DEFINER) expone
 * solo id y nombre, así que cualquier entrenador los ve todos.
 */
export async function obtenerEntrenadoresActivos(client: PoolClient): Promise<EntrenadorOpcion[]> {
  const { rows } = await client.query<EntrenadorOpcion>('select * from entrenadores_activos()')
  return rows
}

/** Todos los entrenadores, también los inactivos (filtro del historial de reasignaciones). */
export async function obtenerTodosLosEntrenadores(client: PoolClient): Promise<EntrenadorOpcion[]> {
  const { rows } = await client.query<EntrenadorOpcion>(
    `select u.id, p.nombre
       from usuarios u
       join personas p on p.id = u.persona_id
       join persona_roles pr on pr.persona_id = p.id and pr.rol = 'entrenador'
      order by p.nombre`
  )
  return rows
}
