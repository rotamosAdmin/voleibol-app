'use server'

import { refresh } from 'next/cache'
import { accionConPermiso, opcionesAccion } from '@/lib/actions/accion'
import { comprobarPermisoSobrePersonas } from '@/lib/auth/permisos'
import { revocarAccesosUsuario } from '@/lib/auth/sesion'
import { enviarEnlaceRecuperacion } from '@/lib/auth/recuperacion'
import { fijarContrasenaTemporal } from '@/lib/auth/restablecerAcceso'
import { olvidarFallosLogin } from '@/lib/auth/limiteIntentos'
import { ERROR_NO_ADMIN, type ResultadoPersonas } from './personasComun'
import { errorDeAccion } from '@/lib/actions/erroresBD'
import { esUuid } from '@/lib/validacion'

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
  // El email se envía fuera de la transacción: dentro solo se comprueba el permiso y la cuenta.
  const cuenta = await accionConPermiso<ResultadoPersonas>(
    (client) => comprobarPermisoSobrePersonas(client, [personaId]),
    async (client) => {
      const { rows } = await client.query('select 1 from usuarios where persona_id = $1 and activo', [personaId])
      return rows.length > 0 ? { ok: true } : { ok: false, error: 'Esta persona no tiene una cuenta activa.' }
    },
    opcionesAccion('No se ha podido enviar el enlace', { errorSinPermiso: ERROR_NO_ADMIN })
  )
  if (!cuenta.ok) return cuenta

  try {
    if (!(await enviarEnlaceRecuperacion(personaId))) {
      return { ok: false, error: 'Esta cuenta no tiene ningún email al que enviar el enlace. Genera una contraseña temporal.' }
    }
    return { ok: true }
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido enviar el enlace')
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
  const resultado = await accionConPermiso<{ ok: true; usuarioId: string; contrasena: string } | { ok: false; error: string }>(
    (client) => comprobarPermisoSobrePersonas(client, [personaId]),
    async (client, usuarioId) => {
      const fijada = await fijarContrasenaTemporal(client, personaId, usuarioId)
      return fijada ? { ok: true, ...fijada } : { ok: false, error: 'Esta persona no tiene una cuenta activa.' }
    },
    opcionesAccion('No se ha podido generar la contraseña', { errorSinPermiso: ERROR_NO_ADMIN })
  )
  if (!resultado.ok) return resultado

  try {
    await revocarAccesosUsuario(resultado.usuarioId)
    await olvidarFallosLogin(resultado.usuarioId, true)
    refresh()
    return { ok: true, contrasena: resultado.contrasena }
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido generar la contraseña')
  }
}

/**
 * «Quitar verificación en dos pasos» (techdebt #1056): para quien ha perdido
 * el móvil y los códigos de recuperación. Mismo permiso que restablecer la
 * contraseña; `quitar_segundo_factor_usuario()` vuelve a comprobarlo en la
 * base y lo deja auditado. Un rol de gestión tendrá que configurarla de nuevo
 * al entrar (proxy.ts).
 */
export async function quitarSegundoFactorPersona(personaId: string): Promise<ResultadoPersonas> {
  if (!esUuid(personaId)) return { ok: false, error: 'Persona no válida.' }
  const resultado = await accionConPermiso<ResultadoPersonas>(
    (client) => comprobarPermisoSobrePersonas(client, [personaId]),
    async (client) => {
      const { rows } = await client.query<{ quitado: boolean }>(
        'select quitar_segundo_factor_usuario(u.id) as quitado from usuarios u where u.persona_id = $1',
        [personaId]
      )
      return rows[0]?.quitado ? { ok: true } : { ok: false, error: 'Esta cuenta no tiene la verificación en dos pasos activada.' }
    },
    opcionesAccion('No se ha podido quitar la verificación en dos pasos', { errorSinPermiso: ERROR_NO_ADMIN })
  )
  if (resultado.ok) refresh()
  return resultado
}
