import { cookies } from 'next/headers'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { crearSesion, opcionesCookieSesion } from './sesion'
import { consumirToken, crearToken, usuarioDeTokenVigente } from './tokens'
import { estadoSegundoFactor } from './segundoFactor'

/**
 * Login en dos pasos (techdebt #1056). Comprobada la contraseña (o Google, o
 * el enlace de recuperación o de invitación), la cuenta con la verificación
 * en dos pasos activa no recibe todavía la sesión: recibe un token
 * `segundo_factor` de 10 minutos en su propia cookie, y la sesión se abre en
 * /verificar-codigo, con el código de la app o uno de recuperación. Así nadie
 * tiene una sesión, ni a medias, sin el segundo factor.
 */

const EN_PRODUCCION = process.env.NODE_ENV === 'production'
export const NOMBRE_COOKIE_VERIFICACION = EN_PRODUCCION ? '__Host-verificacion' : 'verificacion_token'
const DURACION_COOKIE_S = 10 * 60

export type PasoTrasCredenciales = 'sesion' | 'segundo_factor'

/**
 * Lo que toca tras comprobar las credenciales de `usuarioId`: la sesión, o
 * el segundo paso si tiene la verificación activa. Todo lo que da acceso
 * (login, Google, enlaces) entra por aquí, nunca por `crearSesion` directamente.
 */
export async function abrirSesionTrasCredenciales(usuarioId: string, recordarme = true): Promise<PasoTrasCredenciales> {
  const { activo } = await conTransaccionSistema((client) => estadoSegundoFactor(client, usuarioId))
  if (!activo) {
    await abrirSesion(usuarioId, recordarme)
    return 'sesion'
  }

  const token = await crearToken(usuarioId, 'segundo_factor')
  // «Recordarme» viaja con el token: lo elige la propia persona, no da acceso.
  const almacen = await cookies()
  almacen.set(NOMBRE_COOKIE_VERIFICACION, `${recordarme ? 1 : 0}.${token}`, opcionesCookieSesion(DURACION_COOKIE_S))
  return 'segundo_factor'
}

async function abrirSesion(usuarioId: string, recordarme: boolean): Promise<void> {
  await crearSesion(usuarioId, recordarme)
  // Issue #275: la única fuente fiable de «última actividad». Como sistema:
  // una cuenta no actualiza su propia fila de `usuarios` (techdebt #1041).
  await conTransaccionSistema(async (client) => {
    await client.query('update usuarios set ultimo_login_en = now() where id = $1', [usuarioId])
  })
}

async function leerCookie(): Promise<{ token: string; recordarme: boolean } | null> {
  const valor = (await cookies()).get(NOMBRE_COOKIE_VERIFICACION)?.value ?? ''
  const [recordarme, token] = valor.split('.')
  return token ? { token, recordarme: recordarme === '1' } : null
}

/** La cuenta que está a mitad del login, pendiente del código; null si no hay o ha caducado. */
export async function usuarioConVerificacionPendiente(): Promise<string | null> {
  const pendiente = await leerCookie()
  return pendiente ? usuarioDeTokenVigente(pendiente.token, 'segundo_factor') : null
}

/** Código ya comprobado: gasta el token, borra su cookie y abre la sesión. `false` si el token ya no vale. */
export async function completarVerificacion(usuarioId: string): Promise<boolean> {
  const pendiente = await leerCookie()
  if (!pendiente || (await consumirToken(pendiente.token, 'segundo_factor')) !== usuarioId) return false
  await borrarCookie()
  await abrirSesion(usuarioId, pendiente.recordarme)
  return true
}

/** «Volver al inicio de sesión»: anula el login a medias y borra su cookie. */
export async function descartarVerificacionPendiente(): Promise<void> {
  const pendiente = await leerCookie()
  if (pendiente) await consumirToken(pendiente.token, 'segundo_factor')
  await borrarCookie()
}

async function borrarCookie(): Promise<void> {
  ;(await cookies()).set(NOMBRE_COOKIE_VERIFICACION, '', opcionesCookieSesion(0))
}
