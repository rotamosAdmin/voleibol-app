import type { PoolClient } from 'pg'
import { comprobarPermiso } from '@/lib/auth/permisos'

/**
 * Solo quien lleva la sesión ahora mismo puede editarla
 * (entrenador_real_id = usuario, o admin). El RLS de `sesiones` deja
 * escribir a todo el personal del club (techdebt #984): esta es la regla
 * fina. Quien la lleva debe seguir teniendo además el permiso de entrenador
 * (techdebt #893): una persona que perdió el rol no edita las sesiones que
 * aún tenga a su nombre.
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
