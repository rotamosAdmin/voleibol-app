import type { PoolClient } from 'pg'
import { comprobarPermiso } from '@/lib/auth/permisos'

/**
 * Replica la policy "Solo quien lleva la sesión ahora mismo puede editarla"
 * (entrenador_real_id = app_current_user_id() OR es_admin()) — la conexión
 * pg no pasa por PostgREST, así que un UPDATE directo sobre sesiones no
 * hereda RLS: hay que comprobarla a mano (techdebt #171). Quien la lleva
 * debe seguir teniendo además el permiso de entrenador (techdebt #893): una
 * persona que perdió el rol no edita las sesiones que aún tenga a su nombre.
 */
export async function puedeEditarSesion(client: PoolClient, sesionId: string, usuarioId: string): Promise<boolean> {
  const { rows } = await client.query<{ es_admin: boolean; entrenador_real_id: string | null }>(
    'select es_admin() as es_admin, entrenador_real_id from sesiones where id = $1',
    [sesionId]
  )
  const fila = rows[0]
  if (!fila) return false
  if (fila.es_admin) return true
  return fila.entrenador_real_id === usuarioId && (await comprobarPermiso(client, 'accederEntrenador'))
}
