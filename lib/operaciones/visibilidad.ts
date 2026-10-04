import type { PoolClient } from 'pg'
import { comprobarPermiso } from '@/lib/auth/permisos'
import type { Rol } from '@/lib/auth/roles'

/**
 * Qué operaciones ve quien tiene `accederOperaciones` sin `gestionarClub` —
 * solo las que le afectan, según el ámbito de cada uno de sus roles:
 *
 * - director técnico (feature #603): área "Dirección Técnica".
 * - responsable de material (feature #604): área "Material" y, además, las
 *   incidencias de subtipo `material` — el trigger que las crea las mete
 *   todas en "Administración" (`crear_operacion_para_incidencia()`).
 *
 * En ambos casos, también las asignadas a alguien de ese rol y las que ha
 * abierto alguien de ese rol. Con varios roles, la unión. El admin
 * (`gestionarClub`) las ve todas. Punto único: la bandeja, sus actions y el
 * bloque del Resumen.
 *
 * Condiciones SQL sobre la tabla `operaciones` con alias `o`.
 */
const AMBITOS: Partial<Record<Rol, { area: string; extra?: string }>> = {
  director_tecnico: { area: 'Dirección Técnica' },
  responsable_material: {
    area: 'Material',
    extra: `exists (select 1 from incidencias i where i.id = o.id and i.tipo = 'material')`,
  },
}

function condicionAmbito(rol: Rol, { area, extra }: { area: string; extra?: string }): string {
  return `(
  o.area_responsable = '${area}'
  ${extra ? `or ${extra}` : ''}
  or exists (
    select 1 from usuarios u join persona_roles pr on pr.persona_id = u.persona_id
     where u.id = o.responsable_id and pr.rol = '${rol}'
  )
  or exists (
    select 1 from usuarios u join persona_roles pr on pr.persona_id = u.persona_id
     where u.id = o.creador_id and pr.rol = '${rol}'
  )
)`
}

/**
 * Filtro para el `where` de una consulta sobre `operaciones o`: `true` para
 * quien las ve todas, la unión de los ámbitos de sus roles para el resto.
 * `null` si no puede entrar en Operaciones.
 */
export async function filtroOperacionesVisibles(client: PoolClient): Promise<string | null> {
  if (await comprobarPermiso(client, 'gestionarClub')) return 'true'
  if (!(await comprobarPermiso(client, 'accederOperaciones'))) return null
  const { rows } = await client.query<{ rol: Rol }>(
    `select pr.rol
       from usuarios u
       join persona_roles pr on pr.persona_id = u.persona_id
      where u.id = app_current_user_id()`
  )
  const condiciones = rows.flatMap(({ rol }) => {
    const ambito = AMBITOS[rol]
    return ambito ? [condicionAmbito(rol, ambito)] : []
  })
  return condiciones.length > 0 ? `(${condiciones.join(' or ')})` : 'false'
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
