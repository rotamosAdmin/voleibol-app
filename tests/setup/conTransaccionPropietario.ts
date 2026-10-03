import { Pool, type PoolClient } from 'pg'
import { DATABASE_URL_PROPIETARIO } from './config'

// Feature #583 (RLS real): la app conecta con `app_voleibol`, sujeto a RLS
// (lib/db/pool.ts). Sembrar, limpiar y comprobar datos de prueba no es
// código de la app: va con la conexión de dueño (la misma que usan las
// migraciones), igual que hace `admin` (service role) en seedUsuarios.ts.
// Nunca usar este helper para ejercitar el código que se está probando.
const poolPropietario = new Pool({ connectionString: DATABASE_URL_PROPIETARIO, max: 2 })

export async function conTransaccionPropietario<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await poolPropietario.connect()
  try {
    await client.query('BEGIN')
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
