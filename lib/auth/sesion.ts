import { randomBytes } from 'node:crypto'
import { cookies } from 'next/headers'
import { cache } from 'react'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { hashToken } from './tokenHash'

export const NOMBRE_COOKIE_SESION = 'sesion_token'

const DURACION_SESION_MS = 30 * 24 * 60 * 60 * 1000

function opcionesCookie(maxAgeSegundos?: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    // Sin maxAge, es una cookie de sesión de navegador (issue #502,
    // "Recordarme" desmarcado): desaparece al cerrar el navegador. La fila
    // en sesiones_autenticacion dura los mismos 30 días independientemente
    // — solo cambia cuánto la recuerda el navegador, no el servidor.
    ...(maxAgeSegundos !== undefined ? { maxAge: maxAgeSegundos } : {}),
  }
}

// Genera una sesión propia para `perfilId`, la guarda en
// sesiones_autenticacion y deja el token (en claro) en una cookie httpOnly.
// Devuelve también el token en claro — no lo usa ningún llamador real
// todavía, pero permite comprobar el ciclo completo en tests sin depender
// de que cookies().set() tenga efecto observable (el mock de next/headers
// usado en tests, tests/setup/mockNextHeaders.ts, no lo tiene).
export async function crearSesion(perfilId: string, recordarme = true): Promise<string> {
  const token = randomBytes(32).toString('hex')
  const expiraEn = new Date(Date.now() + DURACION_SESION_MS)

  await conTransaccionSistema(async (client) => {
    await client.query(
      'insert into sesiones_autenticacion (token_hash, usuario_id, expira_en) values ($1, $2, $3)',
      [hashToken(token), perfilId, expiraEn]
    )
  })

  const almacen = await cookies()
  almacen.set(NOMBRE_COOKIE_SESION, token, opcionesCookie(recordarme ? DURACION_SESION_MS / 1000 : undefined))

  return token
}

export async function destruirSesion(): Promise<void> {
  const almacen = await cookies()
  const token = almacen.get(NOMBRE_COOKIE_SESION)?.value

  if (token) {
    await conTransaccionSistema(async (client) => {
      await client.query('delete from sesiones_autenticacion where token_hash = $1', [hashToken(token)])
    })
  }

  almacen.set(NOMBRE_COOKIE_SESION, '', opcionesCookie(0))
}

/**
 * Borra las sesiones abiertas de `usuarioId` salvo, si se indica, la de
 * `exceptoTokenHash` (techdebt #890). Se llama al fijar una contraseña nueva
 * por cualquier vía: quien tuviera una sesión robada la pierde. Por el camino
 * de sistema (solo él toca `sesiones_autenticacion`, techdebt #892): quien
 * llama la lanza justo después de confirmar la contraseña nueva.
 */
export async function revocarSesionesUsuario(usuarioId: string, exceptoTokenHash: string | null = null): Promise<void> {
  await conTransaccionSistema(async (client) => {
    await client.query(
      'delete from sesiones_autenticacion where usuario_id = $1 and ($2::text is null or token_hash <> $2)',
      [usuarioId, exceptoTokenHash]
    )
  })
}

/** Hash del token de la sesión de esta petición, o null si no hay cookie. */
export async function tokenHashSesionActual(): Promise<string | null> {
  const almacen = await cookies()
  const token = almacen.get(NOMBRE_COOKIE_SESION)?.value
  return token ? hashToken(token) : null
}

// Sin dependencia de next/headers para que proxy.ts (sub-issue 120.2) la
// reutilice tal cual, hasheando él mismo la cookie que lee de NextRequest.
export async function buscarSesionPorToken(tokenHash: string): Promise<string | null> {
  return conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ usuario_id: string }>(
      'select usuario_id from sesiones_autenticacion where token_hash = $1 and expira_en > now()',
      [tokenHash]
    )
    return rows[0]?.usuario_id ?? null
  })
}

/**
 * Usuario de la sesión de esta petición. `cache()` (techdebt #899): el
 * layout, la página y `exigirPermiso()` la piden en el mismo renderizado y se
 * resuelve una vez. Fuera de un renderizado (Server Actions, Route Handlers)
 * `cache()` no guarda nada y cada llamada consulta.
 */
export const obtenerUsuarioActual = cache(async (): Promise<string | null> => {
  const almacen = await cookies()
  const token = almacen.get(NOMBRE_COOKIE_SESION)?.value
  if (!token) return null

  return buscarSesionPorToken(hashToken(token))
})
