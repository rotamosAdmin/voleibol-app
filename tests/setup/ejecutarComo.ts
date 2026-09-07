import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'

/**
 * Ejecuta `fn` dentro de una transacción con `app.current_user_id` fijado a
 * `usuarioId` (igual que hace la app en producción vía lib/db/), capturando
 * cualquier excepción como un `error` al estilo `{ data, error }` de
 * supabase-js. Sustituye a `cliente.rpc()`/`cliente.from()` con un cliente
 * autenticado por JWT (`clienteComo()`) en tests/rpc/* — esa técnica ejercita
 * las funciones/policies vía PostgREST, que deja de tener identidad en
 * cuanto `app_current_user_id()` pierde el fallback a `auth.uid()`
 * (techdebt #157). Las funciones `SECURITY DEFINER` ya comprueban permisos
 * internamente igual que antes; lo único que cambia es el mecanismo de
 * llamada, no la lógica de negocio que se está probando.
 */
export async function ejecutarComo<T>(
  usuarioId: string,
  fn: (client: PoolClient) => Promise<T>
): Promise<{ data: T; error: null } | { data: null; error: { message: string } }> {
  try {
    const data = await conTransaccion(fn, usuarioId)
    return { data, error: null }
  } catch (e) {
    return { data: null, error: { message: (e as Error).message } }
  }
}
