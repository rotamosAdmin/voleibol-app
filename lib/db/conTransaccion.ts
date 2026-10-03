import type { PoolClient } from 'pg'
import { pool } from './pool'

// Feature #583 (RLS real): la conexión de `pool` corre con el rol
// `app_voleibol`, que no es dueño de las tablas, así que las políticas de RLS
// se aplican de verdad. Toda transacción declara en nombre de quién corre:
//
// - `conTransaccion(fn, usuarioId)`: un usuario con sesión. Fija
//   `app.current_user_id`, que las políticas leen vía app_current_user_id().
// - `conTransaccionSistema(fn)`: un proceso sin usuario (login, sesión,
//   tokens, crons, alertas, páginas públicas). Fija `app.contexto = 'sistema'`,
//   que las políticas leen vía app_es_sistema(). Es el único camino sin
//   usuario y debe poder encontrarse con grep: usarlo solo donde de verdad no
//   hay nadie identificado todavía.
//
// Se usa set_config(..., true) en vez de `SET LOCAL ... = $1` porque SET no
// admite parámetros ligados; con is_local=true dura solo la transacción.
async function ejecutarEnTransaccion<T>(
  fn: (client: PoolClient) => Promise<T>,
  clave: 'app.current_user_id' | 'app.contexto',
  valor: string
): Promise<T> {
  if (!pool.options.connectionString) {
    throw new Error('Falta DATABASE_URL_APP (conexión con el rol app_voleibol, ver docs/CI.md).')
  }
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('select set_config($1, $2, true)', [clave, valor])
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

export async function conTransaccion<T>(
  fn: (client: PoolClient) => Promise<T>,
  usuarioId: string
): Promise<T> {
  return ejecutarEnTransaccion(fn, 'app.current_user_id', usuarioId)
}

export async function conTransaccionSistema<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  return ejecutarEnTransaccion(fn, 'app.contexto', 'sistema')
}
