'use server'

import { refresh } from 'next/cache'
import { accionConSesion, type ErrorAccion } from '@/lib/actions/accion'
import { errorDeAccion } from '@/lib/actions/erroresBD'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { obtenerClubActual } from '@/lib/club'
import { codigoQr, type CodigoQr } from '@/lib/auth/codigoQr'
import { uriOtpauth } from '@/lib/auth/totp'
import {
  comprobarCodigoConLimite,
  confirmarAltaSegundoFactor,
  desactivarSegundoFactor,
  estadoSegundoFactor,
  prepararAltaSegundoFactor,
  regenerarCodigosRecuperacion,
} from '@/lib/auth/segundoFactor'

// Verificación en dos pasos de la cuenta propia (techdebt #1056): Mi cuenta
// y la pantalla obligatoria /configurar-verificacion. Siempre la cuenta de la
// sesión. Las credenciales se tocan como sistema (techdebt #1041), después de
// comprobar la sesión con `accionConSesion`.

const ERROR_CODIGO = 'El código no es correcto o ya se ha usado.'

export type ResultadoPrepararSegundoFactor = { ok: true; secreto: string; qr: CodigoQr } | ErrorAccion
export type ResultadoCodigosRecuperacion = { ok: true; codigos: string[] } | ErrorAccion

/** La cuenta de la sesión (con `accionConSesion`) y cómo se llamará en la app del móvil: su email o, sin él, su usuario. */
async function cuentaPropiaConSesion() {
  return accionConSesion<{ ok: true; usuarioId: string; nombreCuenta: string }>(
    async (client, usuarioId) => {
      const { rows } = await client.query<{ nombre: string | null }>(
        'select coalesce(email, username) as nombre from usuarios_completos where id = $1',
        [usuarioId]
      )
      return { ok: true, usuarioId, nombreCuenta: rows[0]?.nombre ?? '' }
    },
    { contexto: 'segundoFactor:' }
  )
}

/** Empieza el alta: un secreto nuevo, con su QR y la clave para escribirla a mano. */
export async function prepararSegundoFactor(): Promise<ResultadoPrepararSegundoFactor> {
  const cuenta = await cuentaPropiaConSesion()
  if (!cuenta.ok) return cuenta
  try {
    const secreto = await conTransaccionSistema((client) => prepararAltaSegundoFactor(client, cuenta.usuarioId))
    if (!secreto) return { ok: false, error: 'Ya tienes la verificación en dos pasos activada.' }
    const club = await obtenerClubActual()
    return { ok: true, secreto, qr: codigoQr(uriOtpauth(secreto, club.nombre, cuenta.nombreCuenta)) }
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido empezar la verificación en dos pasos')
  }
}

/** Confirma el alta con el primer código de la app y devuelve los códigos de recuperación (solo esta vez). */
export async function activarSegundoFactor(codigo: string): Promise<ResultadoCodigosRecuperacion> {
  const cuenta = await cuentaPropiaConSesion()
  if (!cuenta.ok) return cuenta
  try {
    const codigos = await conTransaccionSistema((client) => confirmarAltaSegundoFactor(client, cuenta.usuarioId, codigo))
    if (!codigos) return { ok: false, error: 'El código no es correcto. Comprueba que la hora del móvil es la correcta.' }
    refresh()
    return { ok: true, codigos }
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido activar la verificación en dos pasos')
  }
}

/** Códigos de recuperación nuevos, con un código de la cuenta (los anteriores dejan de valer). */
export async function regenerarCodigosSegundoFactor(codigo: string): Promise<ResultadoCodigosRecuperacion> {
  const cuenta = await cuentaPropiaConSesion()
  if (!cuenta.ok) return cuenta
  try {
    if (!(await comprobarCodigoConLimite(cuenta.usuarioId, codigo))) return { ok: false, error: ERROR_CODIGO }
    const codigos = await conTransaccionSistema((client) => regenerarCodigosRecuperacion(client, cuenta.usuarioId))
    if (!codigos) return { ok: false, error: 'No tienes la verificación en dos pasos activada.' }
    refresh()
    return { ok: true, codigos }
  } catch (error) {
    return errorDeAccion(error, 'No se han podido generar los códigos')
  }
}

/** Quita la verificación de la cuenta propia, con un código; no si su rol la tiene obligatoria. */
export async function desactivarSegundoFactorPropio(codigo: string): Promise<{ ok: true } | ErrorAccion> {
  const cuenta = await cuentaPropiaConSesion()
  if (!cuenta.ok) return cuenta
  try {
    const { obligatorio } = await conTransaccionSistema((client) => estadoSegundoFactor(client, cuenta.usuarioId))
    if (obligatorio) return { ok: false, error: 'Tu rol gestiona datos del club: la verificación en dos pasos es obligatoria.' }
    if (!(await comprobarCodigoConLimite(cuenta.usuarioId, codigo))) return { ok: false, error: ERROR_CODIGO }
    await conTransaccionSistema((client) => desactivarSegundoFactor(client, cuenta.usuarioId))
    refresh()
    return { ok: true }
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido desactivar la verificación en dos pasos')
  }
}
