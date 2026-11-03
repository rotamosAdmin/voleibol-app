import { randomBytes } from 'node:crypto'
import { cookies } from 'next/headers'
import { cache } from 'react'
import type { PoolClient } from 'pg'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { hashToken } from './tokenHash'

const EN_PRODUCCION = process.env.NODE_ENV === 'production'

// En producción con el prefijo `__Host-` (techdebt #1042): el navegador solo
// la acepta con `Secure`, `Path=/` y sin `Domain`, así que ningún subdominio
// puede fijarla ni leerla. En local, sin HTTPS, el navegador la rechazaría.
export const NOMBRE_COOKIE_SESION = EN_PRODUCCION ? '__Host-sesion' : 'sesion_token'

const DIA_MS = 24 * 60 * 60 * 1000

// Caducidad de la sesión (techdebt #1042): 14 días sin usarla, y 90 como
// mucho desde que se abrió aunque se use a diario. Usarla renueva
// `expira_en` como mucho una vez al día (`resolverSesion`).
const INACTIVIDAD_MAXIMA_MS = 14 * DIA_MS
const DURACION_MAXIMA_MS = 90 * DIA_MS

/** Atributos de la cookie de sesión; también al borrarla (`maxAge` 0), que con `__Host-` exige los mismos. */
export function opcionesCookieSesion(maxAgeSegundos?: number) {
  return {
    httpOnly: true,
    secure: EN_PRODUCCION,
    sameSite: 'lax' as const,
    path: '/',
    // Sin maxAge, es una cookie de sesión de navegador (issue #502,
    // "Recordarme" desmarcado): desaparece al cerrar el navegador. Con él,
    // dura lo máximo que puede durar la sesión; la inactividad la vigila el
    // servidor, que deja de aceptarla antes.
    ...(maxAgeSegundos !== undefined ? { maxAge: maxAgeSegundos } : {}),
  }
}

// Genera una sesión propia para `perfilId`, la guarda en
// sesiones_autenticacion y deja el token (en claro) en una cookie httpOnly.
// Devuelve también el token en claro — ningún llamador de la app lo usa,
// pero permite comprobar el ciclo completo en tests sin depender
// de que cookies().set() tenga efecto observable (el mock de next/headers
// usado en tests, tests/setup/mockNextHeaders.ts, no lo tiene).
export async function crearSesion(perfilId: string, recordarme = true): Promise<string> {
  const token = randomBytes(32).toString('hex')
  const expiraEn = new Date(Date.now() + INACTIVIDAD_MAXIMA_MS)

  await conTransaccionSistema(async (client) => {
    await client.query(
      'insert into sesiones_autenticacion (token_hash, usuario_id, expira_en) values ($1, $2, $3)',
      [hashToken(token), perfilId, expiraEn]
    )
  })

  const almacen = await cookies()
  almacen.set(NOMBRE_COOKIE_SESION, token, opcionesCookieSesion(recordarme ? DURACION_MAXIMA_MS / 1000 : undefined))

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

  almacen.set(NOMBRE_COOKIE_SESION, '', opcionesCookieSesion(0))
}

/**
 * Cierra todo lo que da acceso a la cuenta `usuarioId` (techdebt #890 y
 * #1042): sus sesiones abiertas, salvo la de `exceptoTokenHash` si se indica,
 * y sus enlaces pendientes (recuperación, invitación y cambio de email). Se
 * llama al fijar una contraseña nueva por cualquier vía: quien tuviera una
 * sesión o un enlace robados los pierde. Por el camino de sistema (solo él
 * toca `sesiones_autenticacion` y `tokens_credencial`, techdebt #892): quien
 * llama la lanza justo después de confirmar la contraseña nueva.
 */
export async function revocarAccesosUsuario(usuarioId: string, exceptoTokenHash: string | null = null): Promise<void> {
  await conTransaccionSistema(async (client) => {
    await client.query(
      'delete from sesiones_autenticacion where usuario_id = $1 and ($2::text is null or token_hash <> $2)',
      [usuarioId, exceptoTokenHash]
    )
    await client.query('update tokens_credencial set usado_en = now() where usuario_id = $1 and usado_en is null', [usuarioId])
  })
}

/**
 * Cierra las demás sesiones abiertas de `usuarioId`, no la de esta petición
 * (feature #1057: «Cerrar las demás sesiones» de Mi cuenta), y devuelve
 * cuántas estaban vigentes. A diferencia de `revocarAccesosUsuario`, no toca
 * los enlaces pendientes: no se ha fijado ninguna contraseña. Sin cookie no
 * hay sesión que conservar y no cierra nada.
 */
export async function cerrarOtrasSesiones(usuarioId: string): Promise<number> {
  const tokenHashActual = await tokenHashSesionActual()
  if (!tokenHashActual) return 0

  return conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ cerradas: number }>(
      `with borradas as (
         delete from sesiones_autenticacion where usuario_id = $1 and token_hash <> $2 returning expira_en
       )
       select count(*) filter (where expira_en > now())::int as cerradas from borradas`,
      [usuarioId, tokenHashActual]
    )
    return rows[0].cerradas
  })
}

/** Hash del token de la sesión de esta petición, o null si no hay cookie. */
export async function tokenHashSesionActual(): Promise<string | null> {
  const almacen = await cookies()
  const token = almacen.get(NOMBRE_COOKIE_SESION)?.value
  return token ? hashToken(token) : null
}

/**
 * Una sesión vigente y el estado de su cuenta. `activo` y
 * `debeCambiarContrasena` son null si la cuenta ya no existe.
 */
export type EstadoSesion = { usuarioId: string; activo: boolean | null; debeCambiarContrasena: boolean | null }

/**
 * La sesión vigente de `tokenHash` con el estado de su cuenta, dentro de una
 * transacción de sistema. Con `renovar` (lo hace `proxy.ts` en cada
 * petición) alarga `expira_en` hasta 14 días desde ahora, sin pasar de 90
 * desde que se abrió, como mucho una vez al día: así una sesión caduca por
 * inactividad sin escribir en la base en cada petición.
 */
export async function resolverSesion(client: PoolClient, tokenHash: string, renovar: boolean): Promise<EstadoSesion | null> {
  const { rows } = await client.query<{ usuario_id: string; activo: boolean | null; debe_cambiar_contrasena: boolean | null }>(
    `select s.usuario_id, u.activo, u.debe_cambiar_contrasena
       from sesiones_autenticacion s
       left join usuarios u on u.id = s.usuario_id
      where s.token_hash = $1 and s.expira_en > now()`,
    [tokenHash]
  )
  const fila = rows[0]
  if (!fila) return null

  if (renovar) {
    await client.query(
      `update sesiones_autenticacion
          set expira_en = least(now() + make_interval(secs => $2), creado_en + make_interval(secs => $3))
        where token_hash = $1
          and expira_en < least(now() + make_interval(secs => $2), creado_en + make_interval(secs => $3)) - interval '1 day'`,
      [tokenHash, INACTIVIDAD_MAXIMA_MS / 1000, DURACION_MAXIMA_MS / 1000]
    )
  }
  return { usuarioId: fila.usuario_id, activo: fila.activo, debeCambiarContrasena: fila.debe_cambiar_contrasena }
}

// Sin dependencia de next/headers: la sesión de un token ya hasheado, sin
// mirar el estado de la cuenta.
export async function buscarSesionPorToken(tokenHash: string): Promise<string | null> {
  const sesion = await conTransaccionSistema((client) => resolverSesion(client, tokenHash, false))
  return sesion?.usuarioId ?? null
}

/**
 * La sesión de esta petición con el estado de su cuenta, sin filtrar. Solo
 * para lo que tiene que funcionar con la contraseña temporal pendiente
 * (`cambiarContrasenaInicial`); el resto usa `obtenerUsuarioActual`.
 * `cache()` (techdebt #899): se resuelve una vez por renderizado; fuera de
 * uno (Server Actions, Route Handlers) cada llamada consulta.
 */
export const obtenerSesionActual = cache(async (): Promise<EstadoSesion | null> => {
  const almacen = await cookies()
  const token = almacen.get(NOMBRE_COOKIE_SESION)?.value
  if (!token) return null

  const tokenHash = hashToken(token)
  return conTransaccionSistema((client) => resolverSesion(client, tokenHash, false))
})

/**
 * Usuario de la sesión de esta petición, solo si la cuenta está activa y no
 * tiene pendiente cambiar la contraseña temporal (techdebt #1042): la misma
 * regla que `proxy.ts` aplica al navegar, aquí para toda Server Action y
 * ruta de `app/api` (también las que el `matcher` del proxy no cubre). El
 * acuse de privacidad pendiente lo sigue bloqueando solo el proxy: es un
 * aviso, no un control de acceso.
 */
export async function obtenerUsuarioActual(): Promise<string | null> {
  const sesion = await obtenerSesionActual()
  return sesion?.activo && sesion.debeCambiarContrasena === false ? sesion.usuarioId : null
}
