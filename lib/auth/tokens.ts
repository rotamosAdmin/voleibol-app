import { randomBytes } from 'node:crypto'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { hashToken } from './tokenHash'

// `segundo_factor` (techdebt #1056): el login con la contraseña (o Google) ya
// comprobada, pendiente del código de la verificación en dos pasos
// (`lib/auth/verificacionPendiente.ts`). Viaja en una cookie, no en un email.
export type TipoTokenCredencial = 'recuperacion' | 'invitacion' | 'segundo_factor'

/**
 * Los dos pasos de un cambio del correo de acceso (feature #1084): primero lo
 * aprueba el buzón de quien lo pide (`aprobacion_cambio_email`) y después lo
 * confirma la dirección nueva (`cambio_email`). Los dos llevan el correo
 * pedido en `email_nuevo`.
 */
export type TipoTokenCambioEmail = 'aprobacion_cambio_email' | 'cambio_email'

const DURACION_MS: Record<TipoTokenCredencial | TipoTokenCambioEmail, number> = {
  recuperacion: 60 * 60 * 1000,
  invitacion: 7 * 24 * 60 * 60 * 1000,
  aprobacion_cambio_email: 24 * 60 * 60 * 1000,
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
 * Token de un paso del cambio de email (features #675 y #1084): como
 * `crearToken`, pero guarda el email nuevo en el propio token — no se aplica
 * a `usuarios` hasta que se confirma. Una aprobación nueva es una solicitud
 * nueva: anula los dos pasos pendientes de la cuenta; una confirmación, solo
 * las confirmaciones pendientes. Solo vale el último enlace enviado.
 */
export async function crearTokenCambioEmail(
  usuarioId: string,
  emailNuevo: string,
  tipo: TipoTokenCambioEmail = 'cambio_email'
): Promise<string> {
  const token = randomBytes(32).toString('hex')
  const expiraEn = new Date(Date.now() + DURACION_MS[tipo])
  const anulados: TipoTokenCambioEmail[] = tipo === 'aprobacion_cambio_email' ? ['aprobacion_cambio_email', 'cambio_email'] : ['cambio_email']

  await conTransaccionSistema(async (client) => {
    await client.query(
      `update tokens_credencial set usado_en = now()
        where usuario_id = $1 and tipo = any($2::text[]) and usado_en is null`,
      [usuarioId, anulados]
    )
    await client.query(
      `insert into tokens_credencial (usuario_id, tipo, token_hash, expira_en, email_nuevo)
       values ($1, $2, $3, $4, $5)`,
      [usuarioId, tipo, hashToken(token), expiraEn, emailNuevo]
    )
  })

  return token
}

/** Cambio de email pendiente de una cuenta: en qué paso está y a qué dirección. */
export type CambioEmailPendiente = { email: string; paso: 'aprobacion' | 'confirmacion' }

/** El cambio de email vigente más reciente de una cuenta, o null si no hay ninguno. */
export async function emailPendienteDeConfirmar(usuarioId: string): Promise<CambioEmailPendiente | null> {
  return conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ email_nuevo: string; tipo: TipoTokenCambioEmail }>(
      `select email_nuevo, tipo from tokens_credencial
        where usuario_id = $1 and tipo in ('aprobacion_cambio_email', 'cambio_email') and usado_en is null and expira_en > now()
        order by creado_en desc limit 1`,
      [usuarioId]
    )
    const fila = rows[0]
    return fila ? { email: fila.email_nuevo, paso: fila.tipo === 'cambio_email' ? 'confirmacion' : 'aprobacion' } : null
  })
}

/**
 * Consume un token de un paso del cambio de email con la misma garantía que
 * `consumirToken` (un solo uso, también ante dos consumos concurrentes).
 * `confirmarCambioEmail` lo gasta después de aplicar el cambio: si aplicarlo
 * falla (email ya usado por otra cuenta), el token no queda gastado.
 */
export async function consumirTokenCambioEmail(
  token: string,
  tipo: TipoTokenCambioEmail = 'cambio_email'
): Promise<{ usuarioId: string; emailNuevo: string } | null> {
  return conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ usuario_id: string; email_nuevo: string }>(
      `update tokens_credencial
          set usado_en = now()
        where token_hash = $1
          and tipo = $2
          and usado_en is null
          and expira_en > now()
        returning usuario_id, email_nuevo`,
      [hashToken(token), tipo]
    )
    return rows[0] ? { usuarioId: rows[0].usuario_id, emailNuevo: rows[0].email_nuevo } : null
  })
}
