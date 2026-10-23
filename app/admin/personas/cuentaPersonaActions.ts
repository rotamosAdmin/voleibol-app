'use server'

import { refresh } from 'next/cache'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermisoSobrePersonas } from '@/lib/auth/permisos'
import { obtenerUsuarioActual, revocarSesionesUsuario } from '@/lib/auth/sesion'
import { enviarEnlaceRecuperacion } from '@/lib/auth/recuperacion'
import { fijarContrasenaTemporal } from '@/lib/auth/restablecerAcceso'
import { olvidarFallosLogin } from '@/lib/auth/limiteIntentos'
import { ERROR_NO_ADMIN, type ResultadoPersonas } from './personasComun'

/**
 * Llave de "Restablecer contraseña" con email de destino (feature #646):
 * envía el enlace de recuperación a la cuenta de `personaId` — a su email
 * de login, al de contacto o a sus tutores (`enviarEnlaceRecuperacion`).
 * Recibe la persona, nunca un email: antes recibía la dirección y quien
 * tuviera el permiso podía hacer que el club escribiera a cualquiera.
 * Bugfix #652 / issue #161: comprueba el permiso en servidor, y una
 * secretaria no puede restablecer el acceso de un admin
 * (`comprobarPermisoSobrePersonas`).
 */
export async function enviarEnlaceRestablecerContrasenaPersona(personaId: string): Promise<ResultadoPersonas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_NO_ADMIN }

  try {
    const cuentaActiva = await conTransaccion(async (client) => {
      if (!(await comprobarPermisoSobrePersonas(client, [personaId]))) return null
      const { rows } = await client.query('select 1 from usuarios where persona_id = $1 and activo', [personaId])
      return rows.length > 0
    }, usuarioId)
    if (cuentaActiva === null) return { ok: false, error: ERROR_NO_ADMIN }
    if (!cuentaActiva) return { ok: false, error: 'Esta persona no tiene una cuenta activa.' }

    if (!(await enviarEnlaceRecuperacion(personaId))) {
      return { ok: false, error: 'Esta cuenta no tiene ningún email al que enviar el enlace. Genera una contraseña temporal.' }
    }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido enviar el enlace: ' + (error as Error).message }
  }
}

export type ResultadoContrasenaTemporal = { ok: true; contrasena: string } | { ok: false; error: string }

/**
 * Llave de "Restablecer contraseña" sin email de destino (feature #646):
 * genera una contraseña temporal aleatoria (`fijarContrasenaTemporal`), que
 * se devuelve una sola vez para que el admin la haga llegar por otro medio,
 * resuelve las solicitudes de restablecimiento abiertas de esa persona y
 * quita los bloqueos de login de la cuenta. Mismo permiso que el enlace.
 */
export async function generarContrasenaTemporalPersona(personaId: string): Promise<ResultadoContrasenaTemporal> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_NO_ADMIN }

  try {
    const resultado = await conTransaccion(async (client) => {
      if (!(await comprobarPermisoSobrePersonas(client, [personaId]))) return 'sin-permiso' as const
      return fijarContrasenaTemporal(client, personaId, usuarioId)
    }, usuarioId)
    if (resultado === 'sin-permiso') return { ok: false, error: ERROR_NO_ADMIN }
    if (!resultado) return { ok: false, error: 'Esta persona no tiene una cuenta activa.' }

    await revocarSesionesUsuario(resultado.usuarioId)
    await olvidarFallosLogin(resultado.usuarioId, true)
    refresh()
    return { ok: true, contrasena: resultado.contrasena }
  } catch (error) {
    return { ok: false, error: 'No se ha podido generar la contraseña: ' + (error as Error).message }
  }
}
