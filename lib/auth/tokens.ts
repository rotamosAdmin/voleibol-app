import { randomBytes } from 'node:crypto'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { hashToken } from './tokenHash'

export type TipoTokenCredencial = 'recuperacion' | 'invitacion'

const DURACION_MS: Record<TipoTokenCredencial, number> = {
  recuperacion: 60 * 60 * 1000,
  invitacion: 7 * 24 * 60 * 60 * 1000,
}

// Genera un token de un solo uso (recuperación de contraseña o invitación),
// lo guarda hasheado en tokens_credencial y devuelve el token en claro (para
// incluirlo en el enlace del email — nadie lo llama todavía).
export async function crearToken(perfilId: string, tipo: TipoTokenCredencial): Promise<string> {
  const token = randomBytes(32).toString('hex')
  const expiraEn = new Date(Date.now() + DURACION_MS[tipo])

  await conTransaccionSistema(async (client) => {
    await client.query(
      'insert into tokens_credencial (usuario_id, tipo, token_hash, expira_en) values ($1, $2, $3, $4)',
      [perfilId, tipo, hashToken(token), expiraEn]
    )
  })

  return token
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
