import type { PoolClient } from 'pg'
import { conTransaccion, conTransaccionSistema } from '@/lib/db/conTransaccion'

export type TipoIntentoBloqueado = 'login' | 'recuperacion_contrasena'

/**
 * Audita en `historial_intentos_acceso_bloqueado` un intento de entrar con
 * un perfil desactivado (issue #8). `identificador` es lo que identifica el
 * intento: el email o usuario escrito, o el email de la cuenta de Google.
 */
export async function registrarIntentoBloqueado(
  client: PoolClient,
  identificador: string,
  usuarioId: string,
  tipo: TipoIntentoBloqueado
): Promise<void> {
  await client.query(
    'insert into historial_intentos_acceso_bloqueado (email, usuario_id, tipo) values ($1, $2, $3)',
    [identificador, usuarioId, tipo]
  )
}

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
    // Una cuenta sin email (solo nombre de usuario) se audita por su usuario:
    // la columna del historial no admite NULL.
    const { rows } = await client.query<{ identificador: string; activo: boolean }>(
      'select coalesce(email, username) as identificador, activo from usuarios where id = $1',
      [userId]
    )
    const perfil = rows[0]
    if (!perfil || perfil.activo) return false

    await registrarIntentoBloqueado(client, perfil.identificador, userId, 'login')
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
 * Busca, solo a partir de lo que se escribe en recuperar-contraseña (sin
 * sesión todavía), la cuenta por email de login o nombre de usuario — igual
 * que el login (feature #646) — y comprueba si está desactivada, auditando
 * el intento si lo está. Igualdad exacta sin mayúsculas, nunca `ilike`
 * (bugfix #651). Sin `usuarioId` de sesión que fijar va por el camino de
 * sistema (`conTransaccionSistema`, feature #583). null = no existe.
 */
export async function buscarCuentaParaRecuperacion(
  identificador: string
): Promise<{ personaId: string; bloqueado: boolean } | null> {
  const trimmed = identificador.trim()
  if (!trimmed) return null

  return conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ id: string; persona_id: string; activo: boolean }>(
      'select id, persona_id, activo from usuarios where lower(email) = lower($1) or lower(username) = lower($1) limit 1',
      [trimmed]
    )
    const perfil = rows[0]
    if (!perfil) return null
    if (perfil.activo) return { personaId: perfil.persona_id, bloqueado: false }

    await registrarIntentoBloqueado(client, trimmed, perfil.id, 'recuperacion_contrasena')
    return { personaId: perfil.persona_id, bloqueado: true }
  })
}
