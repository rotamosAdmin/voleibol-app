'use server'

import { revalidatePath } from 'next/cache'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { validarDuracionEntrenamiento } from '@/lib/duracionEntrenamiento'

export type ResultadoGuardarAjustesGenerales =
  | { ok: true; duracionEntrenamientoMinutos: number }
  | { ok: false; error: string; errorDuracion?: string }

/**
 * Guarda Ajustes › General (feature #674). Solo `gestionarClub`. Hoy solo
 * la duración por defecto de un entrenamiento: la zona horaria y el idioma
 * se muestran pero no son editables (decisión de alcance de la #674). La
 * nueva duración solo afecta a los entrenamientos que se creen después.
 */
export async function guardarAjustesGenerales(entrada: { duracionEntrenamientoMinutos: unknown }): Promise<ResultadoGuardarAjustesGenerales> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' }

  const autorizado = await conTransaccion((client) => comprobarPermiso(client, 'gestionarClub'), usuarioId)
  if (!autorizado) return { ok: false, error: 'No tienes permiso para cambiar la configuración del club.' }

  const validacion = validarDuracionEntrenamiento(entrada?.duracionEntrenamientoMinutos)
  if (!validacion.ok) return { ok: false, error: 'Revisa los campos marcados.', errorDuracion: validacion.error }

  try {
    await conTransaccion(async (client) => {
      // La policy "Solo admin gestiona clubes" (es_admin()) es la barrera de
      // la base de datos; el permiso de arriba, la de la aplicación.
      const { rowCount } = await client.query(`update clubes set duracion_entrenamiento_minutos = $1`, [validacion.minutos])
      if (rowCount !== 1) throw new Error('clubes: fila no actualizada')
    }, usuarioId)
  } catch (error) {
    console.error('guardarAjustesGenerales:', error)
    return { ok: false, error: 'No se han podido guardar los cambios. Inténtalo de nuevo.' }
  }

  revalidatePath('/admin/ajustes/general')
  return { ok: true, duracionEntrenamientoMinutos: validacion.minutos }
}
