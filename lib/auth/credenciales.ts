import type { PoolClient } from 'pg'

// Las credenciales de una cuenta (`credenciales_usuario`: contraseña y cuenta
// de Google) las toca solo el camino de sistema (techdebt #1041): una
// transacción de usuario, aunque sea de un admin, no las lee ni las escribe.
// Estas funciones se llaman con el `client` de `conTransaccionSistema`, salvo
// `fijarContrasenaUsuario`, que también admite el de quien gestiona personas
// (altas con contraseña temporal y restablecimientos).

/** El hash de la contraseña de la cuenta; `null` si no tiene contraseña. */
export async function leerHashContrasena(client: PoolClient, usuarioId: string): Promise<string | null> {
  const { rows } = await client.query<{ password_hash: string | null }>(
    'select password_hash from credenciales_usuario where usuario_id = $1',
    [usuarioId]
  )
  return rows[0]?.password_hash ?? null
}

/**
 * Fija el hash de la contraseña de la cuenta (`fijar_contrasena_usuario()`:
 * el sistema, o quien gestiona personas en su club salvo sobre las cuentas de
 * dirección si es secretaría). `debeCambiar` fija `debe_cambiar_contrasena`;
 * `null` la deja como está. `false` si la cuenta no existe.
 */
export async function fijarContrasenaUsuario(
  client: PoolClient,
  usuarioId: string,
  passwordHash: string,
  debeCambiar: boolean | null
): Promise<boolean> {
  const { rows } = await client.query<{ fijada: boolean }>('select fijar_contrasena_usuario($1, $2, $3) as fijada', [
    usuarioId,
    passwordHash,
    debeCambiar,
  ])
  return rows[0]?.fijada === true
}
