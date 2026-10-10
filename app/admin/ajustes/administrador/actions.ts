'use server'

import { revalidatePath } from 'next/cache'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { validarNombrePersona } from '@/lib/personas/nombrePersona'
import { solicitarCambioEmail } from '@/lib/auth/cambioEmail'
import { enviarEnlaceRecuperacion } from '@/lib/auth/recuperacion'

export type ResultadoGuardarAdministrador =
  | { ok: true; emailPendiente: string | null }
  | { ok: false; error: string; errorEmail?: string }

const ERROR_SESION = 'Tu sesión ha caducado. Vuelve a iniciar sesión.'
const ERROR_PERMISO = 'No tienes permiso para cambiar estos datos.'

/** Usuario y persona de la sesión, si tiene `gestionarClub` (Ajustes es solo del admin). */
async function cuentaAutorizada(): Promise<{ usuarioId: string; personaId: string } | { error: string }> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { error: ERROR_SESION }

  const personaId = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarClub'))) return null
    const { rows } = await client.query<{ persona_id: string }>('select persona_id from usuarios where id = $1', [usuarioId])
    return rows[0]?.persona_id ?? null
  }, usuarioId)
  return personaId ? { usuarioId, personaId } : { error: ERROR_PERMISO }
}

/**
 * Guarda los datos de la cuenta propia en Ajustes › Administrador (feature
 * #675): el nombre y los apellidos se escriben ya (la base de datos
 * recalcula el nombre de usuario, feature #144); un correo distinto del
 * actual no se aplica — se pide su confirmación (`solicitarCambioEmail`) y
 * queda pendiente. Siempre la persona de la sesión, nunca otra.
 */
export async function guardarDatosAdministrador(entrada: {
  nombre: string
  primerApellido: string
  segundoApellido: string
  email: string
}): Promise<ResultadoGuardarAdministrador> {
  const cuenta = await cuentaAutorizada()
  if ('error' in cuenta) return { ok: false, error: cuenta.error }

  const validacion = validarNombrePersona(entrada)
  if (validacion.error !== null) return { ok: false, error: validacion.error }
  const { nombrePila, primerApellido, segundoApellido } = validacion.nombre

  const emailActual = await conTransaccion(async (client) => {
    await client.query(
      `update personas set nombre_pila = $1::text, primer_apellido = $2::text, segundo_apellido = $3::text
        where id = $4
          and (nombre_pila, primer_apellido, coalesce(segundo_apellido, '')) is distinct from ($1::text, $2::text, coalesce($3::text, ''))`,
      [nombrePila, primerApellido, segundoApellido, cuenta.personaId]
    )
    const { rows } = await client.query<{ email: string | null }>('select email from usuarios where id = $1', [cuenta.usuarioId])
    return rows[0]?.email ?? null
  }, cuenta.usuarioId)

  revalidatePath('/admin', 'layout')

  const emailNuevo = (entrada.email ?? '').trim()
  if (emailNuevo === '' || emailNuevo.toLowerCase() === (emailActual ?? '').toLowerCase()) {
    return { ok: true, emailPendiente: null }
  }

  try {
    const cambio = await solicitarCambioEmail(cuenta.usuarioId, emailNuevo)
    if (!cambio.ok) return { ok: false, error: 'El nombre se ha guardado, pero el correo no.', errorEmail: cambio.error }
  } catch (error) {
    console.error('guardarDatosAdministrador:', error)
    return {
      ok: false,
      error: 'El nombre se ha guardado, pero no se ha podido enviar el enlace de confirmación del correo. Inténtalo de nuevo.',
    }
  }
  return { ok: true, emailPendiente: emailNuevo }
}

/**
 * "Cambiar contraseña" de la cuenta propia (feature #675): el mismo enlace
 * de recuperación que "¿Has olvidado tu contraseña?" (`enviarEnlaceRecuperacion`).
 * Solo para cuentas con contraseña local — con solo Google no hay ninguna
 * que cambiar.
 */
export async function enviarEnlaceCambioContrasena(): Promise<{ ok: true } | { ok: false; error: string }> {
  const cuenta = await cuentaAutorizada()
  if ('error' in cuenta) return { ok: false, error: cuenta.error }

  const tieneContrasena = await conTransaccion(async (client) => {
    const { rows } = await client.query('select 1 from usuarios where id = $1 and password_hash is not null', [cuenta.usuarioId])
    return rows.length > 0
  }, cuenta.usuarioId)
  if (!tieneContrasena) return { ok: false, error: 'Tu cuenta no usa contraseña: accedes con Google.' }

  try {
    if (!(await enviarEnlaceRecuperacion(cuenta.personaId))) {
      return { ok: false, error: 'Tu cuenta no tiene ningún correo al que enviar el enlace.' }
    }
  } catch (error) {
    console.error('enviarEnlaceCambioContrasena:', error)
    return { ok: false, error: 'No se ha podido enviar el enlace. Inténtalo de nuevo.' }
  }
  return { ok: true }
}
