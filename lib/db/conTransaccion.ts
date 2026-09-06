import type { PoolClient } from 'pg'
import { pool } from './pool'

// Ejecuta `fn` dentro de una transacción, fijando `app.current_user_id` para
// esa transacción cuando se pasa `usuarioId` (RLS lo leerá vía
// app_current_user_id(), sub-issue #119.2 — esta función no depende de RLS
// todavía). Se usa set_config(..., true) en vez de `SET LOCAL app.current_user_id
// = $1` porque SET no admite parámetros ligados; set_config con is_local=true
// tiene el mismo efecto (solo dura la transacción) sin concatenar el valor a mano.
export async function conTransaccion<T>(
  fn: (client: PoolClient) => Promise<T>,
  usuarioId?: string
): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    if (usuarioId !== undefined) {
      await client.query('select set_config($1, $2, true)', ['app.current_user_id', usuarioId])
    }
    const resultado = await fn(client)
    await client.query('COMMIT')
    return resultado
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
