import { randomBytes } from 'node:crypto'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { hashToken } from './tokenHash'

// `segundo_factor` (techdebt #1056): el login con la contraseña (o Google) ya
// comprobada, pendiente del código de la verificación en dos pasos
// (`lib/auth/verificacionPendiente.ts`). Viaja en una cookie, no en un email.
export type TipoTokenCredencial = 'recuperacion' | 'invitacion' | 'segundo_factor'

const DURACION_MS: Record<TipoTokenCredencial | 'cambio_email', number> = {
  recuperacion: 60 * 60 * 1000,
  invitacion: 7 * 24 * 60 * 60 * 1000,
  cambio_email: 24 * 60 * 60 * 1000,
  segundo_factor: 10 * 60 * 1000,
}

// Genera un token de un solo uso (recuperación de contraseña, invitación o
// login pendiente del segundo factor), lo guarda hasheado en
// tokens_credencial y devuelve el token en claro, para el enlace del email o
// la cookie. Anula antes los pendientes del mismo tipo de la cuenta
// (techdebt #1042): solo vale el último.
export async function crearToken(perfilId: string, tipo: TipoTokenCredencial): Promise<string> {
  const token = randomBytes(32).toString('hex')
  const expiraEn = new Date(Date.now() + DURACION_MS[tipo])

  await conTransaccionSistema(async (client) => {
    await client.query(
      'update tokens_credencial set usado_en = now() where usuario_id = $1 and tipo = $2 and usado_en is null',
      [perfilId, tipo]
    )
    await client.query(
      'insert into tokens_credencial (usuario_id, tipo, token_hash, expira_en) values ($1, $2, $3, $4)',
      [perfilId, tipo, hashToken(token), expiraEn]
    )
  })

  return token
}

/**
 * Si `token` es del `tipo` esperado, no ha caducado y no se ha usado, sin
 * consumirlo: para comprobar el enlace antes de trabajo que no debe hacer
 * cualquiera sin uno (la consulta de contraseñas filtradas).
 */
export async function tokenVigente(token: string, tipo: TipoTokenCredencial): Promise<boolean> {
  return (await usuarioDeTokenVigente(token, tipo)) !== null
}

/** Como `tokenVigente`, pero devuelve la cuenta del token (o null). */
export async function usuarioDeTokenVigente(token: string, tipo: TipoTokenCredencial): Promise<string | null> {
  return conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ usuario_id: string }>(
      'select usuario_id from tokens_credencial where token_hash = $1 and tipo = $2 and usado_en is null and expira_en > now()',
      [hashToken(token), tipo]
    )
    return rows[0]?.usuario_id ?? null
  })
}

// Consume `token` si existe, es del `tipo` esperado, no ha expirado y no se
// había consumido ya — marca usado_en dentro del propio UPDATE...RETURNING
// para que dos consumos concurrentes del mismo token no puedan pasar ambos
// (el segundo no encuentra ninguna fila que cumpla usado_en is null).
// Devuelve el usuario_id del token, o null si no es válido.
export async function consumirToken(token: string, tipo: TipoTokenCredencial): Promise<string | null> {
  return conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ usuario_id: string }>(
      `update tokens_credencial
          set usado_en = now()
        where token_hash = $1
          and tipo = $2
          and usado_en is null
          and expira_en > now()
        returning usuario_id`,
      [hashToken(token), tipo]
    )
    return rows[0]?.usuario_id ?? null
  })
}

/**
 * Token de cambio de email (feature #675): como `crearToken`, pero guarda el
 * email nuevo en el propio token — no se aplica a `usuarios` hasta que se
 * confirma. Anula antes los cambios pendientes de la misma cuenta, para que
 * solo valga el último enlace enviado.
 */
export async function crearTokenCambioEmail(usuarioId: string, emailNuevo: string): Promise<string> {
  const token = randomBytes(32).toString('hex')
  const expiraEn = new Date(Date.now() + DURACION_MS.cambio_email)

  await conTransaccionSistema(async (client) => {
    await client.query(
      `update tokens_credencial set usado_en = now()
        where usuario_id = $1 and tipo = 'cambio_email' and usado_en is null`,
      [usuarioId]
    )
    await client.query(
      `insert into tokens_credencial (usuario_id, tipo, token_hash, expira_en, email_nuevo)
       values ($1, 'cambio_email', $2, $3, $4)`,
      [usuarioId, hashToken(token), expiraEn, emailNuevo]
    )
  })

  return token
}

/** Email pendiente de confirmar de una cuenta (feature #675), o null si no hay ninguno vigente. */
export async function emailPendienteDeConfirmar(usuarioId: string): Promise<string | null> {
  return conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ email_nuevo: string }>(
      `select email_nuevo from tokens_credencial
        where usuario_id = $1 and tipo = 'cambio_email' and usado_en is null and expira_en > now()
        order by creado_en desc limit 1`,
      [usuarioId]
    )
    return rows[0]?.email_nuevo ?? null
  })
}

/**
 * Consume un token de cambio de email con la misma garantía que
 * `consumirToken` (un solo uso, también ante dos consumos concurrentes).
 * `confirmarCambioEmail` lo gasta después de aplicar el cambio: si aplicarlo
 * falla (email ya usado por otra cuenta), el token no queda gastado.
 */
export async function consumirTokenCambioEmail(token: string): Promise<{ usuarioId: string; emailNuevo: string } | null> {
  return conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ usuario_id: string; email_nuevo: string }>(
      `update tokens_credencial
          set usado_en = now()
        where token_hash = $1
          and tipo = 'cambio_email'
          and usado_en is null
          and expira_en > now()
        returning usuario_id, email_nuevo`,
      [hashToken(token)]
    )
    return rows[0] ? { usuarioId: rows[0].usuario_id, emailNuevo: rows[0].email_nuevo } : null
  })
}
