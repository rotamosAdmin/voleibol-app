import type { PoolClient } from 'pg'
import { conTransaccionPropietario } from './conTransaccionPropietario'

// Techdebt #1041: la contraseña y la cuenta de Google de un usuario viven en
// `credenciales_usuario`, que solo toca el camino de sistema. Los tests las
// siembran y las comprueban con la conexión de dueño, como el resto de datos
// de prueba (nunca para ejercitar el código de la app).

/** Fija (o reemplaza) el hash de la contraseña de un usuario de prueba. */
export async function sembrarHashDePrueba(client: PoolClient, usuarioId: string, passwordHash: string): Promise<void> {
  await client.query(
    `insert into credenciales_usuario (usuario_id, password_hash) values ($1, $2)
     on conflict (usuario_id) do update set password_hash = excluded.password_hash`,
    [usuarioId, passwordHash]
  )
}

/** Fija (o reemplaza) el `google_id` de un usuario de prueba. */
export async function sembrarGoogleIdDePrueba(client: PoolClient, usuarioId: string, googleId: string | null): Promise<void> {
  await client.query(
    `insert into credenciales_usuario (usuario_id, google_id) values ($1, $2)
     on conflict (usuario_id) do update set google_id = excluded.google_id`,
    [usuarioId, googleId]
  )
}

/** El hash de la contraseña guardado; `null` si la cuenta no tiene. */
export async function hashDeContrasenaDe(usuarioId: string): Promise<string | null> {
  return conTransaccionPropietario(async (client) => {
    const { rows } = await client.query<{ password_hash: string | null }>(
      'select password_hash from credenciales_usuario where usuario_id = $1',
      [usuarioId]
    )
    return rows[0]?.password_hash ?? null
  })
}

/** El `google_id` guardado; `null` si la cuenta no tiene. */
export async function googleIdDe(usuarioId: string): Promise<string | null> {
  return conTransaccionPropietario(async (client) => {
    const { rows } = await client.query<{ google_id: string | null }>(
      'select google_id from credenciales_usuario where usuario_id = $1',
      [usuarioId]
    )
    return rows[0]?.google_id ?? null
  })
}
