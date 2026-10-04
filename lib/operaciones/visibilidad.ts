import type { PoolClient } from 'pg'
import { comprobarPermiso } from '@/lib/auth/permisos'

/**
 * Qué operaciones ve quien tiene `accederOperaciones` sin `gestionarClub`
 * (feature #603: el director técnico) — solo las que le afectan: las del
 * área "Dirección Técnica", las asignadas a un director técnico y las que
 * ha abierto un director técnico. El admin (`gestionarClub`) las ve todas.
 * Punto único: la bandeja, sus actions y el bloque del Resumen.
 *
 * Condición SQL sobre la tabla `operaciones` con alias `o`.
 */
const CONDICION_DIRECCION_TECNICA = `(
  o.area_responsable = 'Dirección Técnica'
  or exists (
    select 1 from usuarios u join persona_roles pr on pr.persona_id = u.persona_id
     where u.id = o.responsable_id and pr.rol = 'director_tecnico'
  )
  or exists (
    select 1 from usuarios u join persona_roles pr on pr.persona_id = u.persona_id
     where u.id = o.creador_id and pr.rol = 'director_tecnico'
  )
)`

/**
 * Filtro para el `where` de una consulta sobre `operaciones o`: `true` para
 * quien las ve todas, la condición de arriba para el resto. `null` si no
 * puede entrar en Operaciones.
 */
export async function filtroOperacionesVisibles(client: PoolClient): Promise<string | null> {
  if (await comprobarPermiso(client, 'gestionarClub')) return 'true'
  if (await comprobarPermiso(client, 'accederOperaciones')) return CONDICION_DIRECCION_TECNICA
  return null
}

/** Si todas las operaciones `ids` son visibles para quien llama (ver `filtroOperacionesVisibles`). */
export async function comprobarOperacionesVisibles(client: PoolClient, ids: string[]): Promise<boolean> {
  const filtro = await filtroOperacionesVisibles(client)
  if (filtro === null) return false
  if (filtro === 'true') return true
  const unicos = [...new Set(ids)]
  const { rows } = await client.query<{ total: number }>(
    `select count(*)::int as total from operaciones o where o.id = any($1::uuid[]) and ${filtro}`,
    [unicos]
  )
  return rows[0].total === unicos.length
}
