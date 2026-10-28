import type { PoolClient } from 'pg'

// `email`/`username` nullable desde la issue #502: una persona vinculable
// puede tener cuenta solo con usuario (sin email).
export type PersonaVinculable = { id: string; nombre: string; email: string | null; username: string | null }

/**
 * Personas con usuario propio, para vincular como tutor de una familia sin
 * invitar a alguien duplicado (issue #304). Con `familiaId`, sin las que ya
 * son tutoras de esa familia. Excluye al admin (issue #387): su email no
 * puede quedar expuesto en el selector ni vincularse como tutor.
 */
export async function obtenerPersonasVinculables(client: PoolClient, familiaId: string | null = null): Promise<PersonaVinculable[]> {
  const { rows } = await client.query<PersonaVinculable>(
    `select p.id, p.nombre, u.email, u.username
       from personas p
       join usuarios_completos u on u.persona_id = p.id
      where not exists (
        select 1 from familia_tutores ft where ft.familia_id = $1 and ft.persona_id = p.id
      )
        and not exists (
          select 1 from persona_roles pr where pr.persona_id = p.id and pr.rol = 'admin'
        )
      order by p.nombre`,
    [familiaId]
  )
  return rows
}
