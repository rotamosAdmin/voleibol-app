'use server'

import { refresh, revalidatePath } from 'next/cache'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { validarNombrePersona } from '@/lib/personas/nombrePersona'
import { solicitarCambioEmail } from '@/lib/auth/cambioEmail'
import { enviarEnlaceRecuperacion } from '@/lib/auth/recuperacion'
import { datosSeguros } from '@/lib/actions/erroresBD'

export type ResultadoGuardarCuentaPropia =
  | { ok: true; emailPendiente: string | null }
  | { ok: false; error: string; errorEmail?: string }

const ERROR_SESION = 'Tu sesión ha caducado. Vuelve a iniciar sesión.'

/**
 * Usuario y persona de la sesión, de cualquier rol (feature #723: antes
 * solo el admin, con `gestionarClub`). Una cuenta desactivada o que aún
 * debe cambiar su contraseña inicial no puede usar estas acciones — igual
 * que `proxy.ts` no le deja abrir "Mi cuenta".
 */
async function cuentaDeLaSesion(): Promise<{ usuarioId: string; personaId: string } | { error: string }> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { error: ERROR_SESION }

  const personaId = await conTransaccion(async (client) => {
    const { rows } = await client.query<{ persona_id: string }>(
      'select persona_id from usuarios where id = $1 and activo and not debe_cambiar_contrasena',
      [usuarioId]
    )
    return rows[0]?.persona_id ?? null
  }, usuarioId)
  return personaId ? { usuarioId, personaId } : { error: ERROR_SESION }
}

/**
 * Guarda los datos de la cuenta propia — "Mi cuenta" (feature #723) y
 * Ajustes › Administrador (feature #675): el nombre y los apellidos se
 * escriben ya con `actualizar_nombre_cuenta_propia` (solo esas columnas y
 * solo de la persona de la sesión; la base de datos recalcula el nombre de
 * usuario, feature #144); un correo distinto del actual no se aplica — se
 * pide su confirmación (`solicitarCambioEmail`) y queda pendiente.
 */
export async function guardarDatosCuentaPropia(entrada: {
  nombre: string
  primerApellido: string
  segundoApellido: string
  email: string
}): Promise<ResultadoGuardarCuentaPropia> {
  const cuenta = await cuentaDeLaSesion()
  if ('error' in cuenta) return { ok: false, error: cuenta.error }

  const validacion = validarNombrePersona(entrada)
  if (validacion.error !== null) return { ok: false, error: validacion.error }
  const { nombrePila, primerApellido, segundoApellido } = validacion.nombre

  const emailActual = await conTransaccion(async (client) => {
    await client.query('select actualizar_nombre_cuenta_propia($1, $2, $3)', [nombrePila, primerApellido, segundoApellido])
    const { rows } = await client.query<{ email: string | null }>('select email from usuarios where id = $1', [cuenta.usuarioId])
    return rows[0]?.email ?? null
  }, cuenta.usuarioId)

  // El nombre se ve en la cabecera de cualquier área.
  revalidatePath('/', 'layout')
  refresh()

  const emailNuevo = (entrada.email ?? '').trim()
  if (emailNuevo === '' || emailNuevo.toLowerCase() === (emailActual ?? '').toLowerCase()) {
    return { ok: true, emailPendiente: null }
  }

  try {
    const cambio = await solicitarCambioEmail(cuenta.usuarioId, emailNuevo)
    if (!cambio.ok) return { ok: false, error: 'El nombre se ha guardado, pero el correo no.', errorEmail: cambio.error }
  } catch (error) {
    console.error('guardarDatosCuentaPropia:', datosSeguros(error))
    return {
      ok: false,
      error: 'El nombre se ha guardado, pero no se ha podido enviar el enlace de confirmación del correo. Inténtalo de nuevo.',
    }
  }
  return { ok: true, emailPendiente: emailNuevo }
}

/**
 * "Cambiar contraseña" de la cuenta propia (features #675 y #723): el mismo
 * enlace de recuperación que "¿Has olvidado tu contraseña?"
 * (`enviarEnlaceRecuperacion`). Solo para cuentas con contraseña local —
 * con solo Google no hay ninguna que cambiar.
 */
export async function enviarEnlaceCambioContrasena(): Promise<{ ok: true } | { ok: false; error: string }> {
  const cuenta = await cuentaDeLaSesion()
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
    console.error('enviarEnlaceCambioContrasena:', datosSeguros(error))
    return { ok: false, error: 'No se ha podido enviar el enlace. Inténtalo de nuevo.' }
  }
  return { ok: true }
}
