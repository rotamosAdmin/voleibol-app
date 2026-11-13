'use server'

import type { PoolClient } from 'pg'
import { refresh, revalidatePath } from 'next/cache'
import { accionConSesion } from '@/lib/actions/accion'
import { validarNombrePersona } from '@/lib/personas/nombrePersona'
import { solicitarCambioEmail } from '@/lib/auth/cambioEmail'
import { enviarEnlaceRecuperacion } from '@/lib/auth/recuperacion'
import { cerrarOtrasSesiones } from '@/lib/auth/sesion'
import { datosSeguros, ERROR_SESION_CADUCADA } from '@/lib/actions/erroresBD'

export type ResultadoGuardarCuentaPropia =
  | { ok: true; emailPendiente: string | null }
  | { ok: false; error: string; errorEmail?: string }

/**
 * Persona de la cuenta de la sesión, de cualquier rol (feature #723: antes
 * solo el admin, con `gestionarClub`). Una cuenta desactivada o que aún
 * debe cambiar su contraseña inicial no puede usar estas acciones — igual
 * que `proxy.ts` no le deja abrir "Mi cuenta". `null` si no cumple.
 */
async function comprobarCuentaPropia(client: PoolClient, usuarioId: string): Promise<string | null> {
  const { rows } = await client.query<{ persona_id: string }>(
    'select persona_id from usuarios where id = $1 and activo and not debe_cambiar_contrasena',
    [usuarioId]
  )
  return rows[0]?.persona_id ?? null
}

/**
 * Guarda los datos de la cuenta propia — "Mi cuenta" (feature #723) y
 * Ajustes › Administrador (feature #675): el nombre y los apellidos se
 * escriben ya con `actualizar_nombre_cuenta_propia` (solo esas columnas y
 * solo de la persona de la sesión; la base de datos recalcula el nombre de
 * usuario, feature #144); un correo distinto del actual no se aplica — se
 * pide el cambio (`solicitarCambioEmail`): lo aprueba el correo actual y lo
 * confirma el nuevo (feature #1084). `emailPendiente` es el correo pedido.
 */
export async function guardarDatosCuentaPropia(entrada: {
  nombre: string
  primerApellido: string
  segundoApellido: string
  email: string
}): Promise<ResultadoGuardarCuentaPropia> {
  const validacion = validarNombrePersona(entrada)
  if (validacion.error !== null) return { ok: false, error: validacion.error }
  const { nombrePila, primerApellido, segundoApellido } = validacion.nombre

  const guardado = await accionConSesion<{ ok: true; usuarioId: string; emailActual: string | null }>(
    async (client, usuarioId) => {
      if (!(await comprobarCuentaPropia(client, usuarioId))) return { ok: false, error: ERROR_SESION_CADUCADA }

      await client.query('select actualizar_nombre_cuenta_propia($1, $2, $3)', [nombrePila, primerApellido, segundoApellido])
      const { rows } = await client.query<{ email: string | null }>('select email from usuarios_completos where id = $1', [usuarioId])
      return { ok: true, usuarioId, emailActual: rows[0]?.email ?? null }
    },
    { contexto: 'guardarDatosCuentaPropia:' }
  )
  if (!guardado.ok) return guardado

  // El nombre se ve en la cabecera de cualquier área.
  revalidatePath('/', 'layout')
  refresh()

  const emailNuevo = (entrada.email ?? '').trim()
  if (emailNuevo === '' || emailNuevo.toLowerCase() === (guardado.emailActual ?? '').toLowerCase()) {
    return { ok: true, emailPendiente: null }
  }

  try {
    const cambio = await solicitarCambioEmail(guardado.usuarioId, guardado.usuarioId, emailNuevo)
    if (!cambio.ok) return { ok: false, error: 'El nombre se ha guardado, pero el correo no.', errorEmail: cambio.error }
  } catch (error) {
    console.error('guardarDatosCuentaPropia:', datosSeguros(error))
    return {
      ok: false,
      error: 'El nombre se ha guardado, pero no se ha podido enviar el enlace para aprobar el cambio de correo. Inténtalo de nuevo.',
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
  const cuenta = await accionConSesion<{ ok: true; personaId: string }>(
    async (client, usuarioId) => {
      const personaId = await comprobarCuentaPropia(client, usuarioId)
      if (!personaId) return { ok: false, error: ERROR_SESION_CADUCADA }

      const { rows } = await client.query('select 1 from estado_credenciales_usuario($1) where tiene_contrasena', [usuarioId])
      if (rows.length === 0) return { ok: false, error: 'Tu cuenta no usa contraseña: accedes con Google.' }
      return { ok: true, personaId }
    },
    { contexto: 'enviarEnlaceCambioContrasena:' }
  )
  if (!cuenta.ok) return cuenta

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

/**
 * «Cerrar las demás sesiones» de Mi cuenta (feature #1057): cierra la sesión
 * de la cuenta en el resto de dispositivos (un móvil perdido, un ordenador
 * compartido) sin cambiar la contraseña; la de esta petición sigue abierta.
 * Devuelve cuántas había abiertas. Cuenta propia, de cualquier rol.
 */
export async function cerrarOtrasSesionesCuentaPropia(): Promise<{ ok: true; cerradas: number } | { ok: false; error: string }> {
  const cuenta = await accionConSesion<{ ok: true; usuarioId: string }>(
    async (client, usuarioId) => {
      if (!(await comprobarCuentaPropia(client, usuarioId))) return { ok: false, error: ERROR_SESION_CADUCADA }
      return { ok: true, usuarioId }
    },
    { contexto: 'cerrarOtrasSesionesCuentaPropia:' }
  )
  if (!cuenta.ok) return cuenta

  // Las sesiones solo las toca el camino de sistema (techdebt #892): fuera de la transacción de la cuenta.
  try {
    return { ok: true, cerradas: await cerrarOtrasSesiones(cuenta.usuarioId) }
  } catch (error) {
    console.error('cerrarOtrasSesionesCuentaPropia:', datosSeguros(error))
    return { ok: false, error: 'No se han podido cerrar las sesiones. Inténtalo de nuevo.' }
  }
}
