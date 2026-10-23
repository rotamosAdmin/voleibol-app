'use server'

import { refresh, revalidatePath } from 'next/cache'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { cambiarEmailProteccionDatos } from '@/lib/compliance/emailProteccionDatos'
import { validarEmailProteccionDatos } from '@/lib/compliance/validarEmailProteccionDatos'
import { datosSeguros } from '@/lib/actions/erroresBD'

export type ResultadoGuardarEmailProteccionDatos =
  | { ok: true; email: string }
  | { ok: false; error: string; errorEmail?: string }

/**
 * Guarda el email de protección de datos del club (feature #879) y publica
 * la versión nueva de la política que lo lleva (lib/compliance/
 * emailProteccionDatos.ts). Solo `gestionarClub`.
 */
export async function guardarEmailProteccionDatos(entrada: string): Promise<ResultadoGuardarEmailProteccionDatos> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' }

  const autorizado = await conTransaccion((client) => comprobarPermiso(client, 'gestionarClub'), usuarioId)
  if (!autorizado) return { ok: false, error: 'No tienes permiso para cambiar el email de protección de datos.' }

  const validacion = validarEmailProteccionDatos(entrada)
  if (!validacion.ok) return { ok: false, error: 'Revisa el email.', errorEmail: validacion.error }

  try {
    const resultado = await conTransaccion((client) => cambiarEmailProteccionDatos(client, validacion.email), usuarioId)
    // La política de privacidad se publica con ruta propia y el acuse la lee en cada layout.
    if (resultado.cambiado) revalidatePath('/', 'layout')
    refresh()
    return { ok: true, email: validacion.email }
  } catch (error) {
    console.error('guardarEmailProteccionDatos:', datosSeguros(error))
    return { ok: false, error: 'No se han podido guardar los cambios. Inténtalo de nuevo.' }
  }
}
