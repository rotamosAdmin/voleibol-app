'use server'

import { refresh, revalidatePath } from 'next/cache'
import { accionConPermiso } from '@/lib/actions/accion'
import { cambiarEmailProteccionDatos } from '@/lib/compliance/emailProteccionDatos'
import { validarEmailProteccionDatos } from '@/lib/compliance/validarEmailProteccionDatos'

export type ResultadoGuardarEmailProteccionDatos =
  | { ok: true; email: string }
  | { ok: false; error: string; errorEmail?: string }

/**
 * Guarda el email de protección de datos del club (feature #879) y publica
 * la versión nueva de la política que lo lleva (lib/compliance/
 * emailProteccionDatos.ts). Solo `gestionarClub`.
 */
export async function guardarEmailProteccionDatos(entrada: string): Promise<ResultadoGuardarEmailProteccionDatos> {
  const validacion = validarEmailProteccionDatos(entrada)
  if (!validacion.ok) return { ok: false, error: 'Revisa el email.', errorEmail: validacion.error }

  const resultado = await accionConPermiso<{ ok: true; cambiado: boolean }>(
    'gestionarClub',
    async (client) => ({ ok: true, cambiado: (await cambiarEmailProteccionDatos(client, validacion.email)).cambiado }),
    { contexto: 'guardarEmailProteccionDatos:', errorSinPermiso: 'No tienes permiso para cambiar el email de protección de datos.' }
  )
  if (!resultado.ok) return resultado

  // La política de privacidad se publica con ruta propia y el acuse la lee en cada layout.
  if (resultado.cambiado) revalidatePath('/', 'layout')
  refresh()
  return { ok: true, email: validacion.email }
}
