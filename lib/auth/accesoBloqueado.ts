import { conTransaccion, conTransaccionSistema } from '@/lib/db/conTransaccion'

/**
 * Comprueba si el perfil de `userId` está desactivado y, si lo está, audita
 * el intento en `historial_intentos_acceso_bloqueado` (issue #8). `userId`
 * debe venir de la propia sesión ya autenticada (nunca del cliente) — desde
 * la techdebt #151 la consulta va por `lib/db/` (RLS ya no aplica sobre esa
 * conexión, ver docs/DATABASE.md), así que la propiedad "solo el propio
 * perfil" depende únicamente de que el llamador pase el id correcto.
 */
export async function comprobarBloqueoTrasLogin(userId: string): Promise<boolean> {
  return conTransaccion(async (client) => {
    const { rows } = await client.query<{ email: string; activo: boolean }>(
      'select email, activo from usuarios where id = $1',
      [userId]
    )
    const perfil = rows[0]
    if (!perfil || perfil.activo) return false

    await client.query(
      `insert into historial_intentos_acceso_bloqueado (email, usuario_id, tipo) values ($1, $2, 'login')`,
      [perfil.email, userId]
    )
    return true
  }, userId)
}

/**
 * Igual que comprobarBloqueoTrasLogin(), pero sin auditar — usada por
 * restablecer-contraseña, donde un enlace sin usar de un perfil ya
 * desactivado no debe permitir fijar contraseña nueva (issue #8), pero no
 * hay ningún "intento" que registrar (no se ha intentado autenticar con
 * credenciales).
 */
export async function perfilEstaBloqueado(userId: string): Promise<boolean> {
  return conTransaccion(async (client) => {
    const { rows } = await client.query<{ activo: boolean }>('select activo from usuarios where id = $1', [
      userId,
    ])
    return !!rows[0] && !rows[0].activo
  }, userId)
}

/**
 * Comprueba, solo a partir de un email (sin sesión todavía — la llama
 * recuperar-contraseña antes de resetPasswordForEmail), si el perfil
 * correspondiente está desactivado, y audita el intento si lo está. Sin
 * `usuarioId` de sesión que fijar — antes de la #151 usaba la service role
 * key para saltarse el RLS de "ver el propio perfil"; ahora va por el camino
 * de sistema (`conTransaccionSistema`, feature #583).
 */
export async function comprobarAccesoBloqueadoPorEmail(email: string): Promise<boolean> {
  const trimmed = email.trim()
  if (!trimmed) return false

  return conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ id: string; activo: boolean }>(
      'select id, activo from usuarios where lower(email) = lower($1) limit 1',
      [trimmed]
    )
    const perfil = rows[0]
    if (!perfil || perfil.activo) return false

    await client.query(
      `insert into historial_intentos_acceso_bloqueado (email, usuario_id, tipo) values ($1, $2, 'recuperacion_contrasena')`,
      [trimmed, perfil.id]
    )
    return true
  })
}
