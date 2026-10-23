'use server'

import { revalidatePath } from 'next/cache'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { esPaletaPorDefecto, validarPaleta, type PaletaClub, type RolPaleta } from '@/lib/paletaClub'
import { datosSeguros } from '@/lib/actions/erroresBD'

export type ResultadoGuardarPaleta =
  | { ok: true; paleta: PaletaClub }
  | { ok: false; error: string; errores?: Partial<Record<RolPaleta, string>> }

/**
 * Guarda la paleta de Ajustes › Apariencia (feature #673). Solo
 * `gestionarClub`. Se valida igual que en el formulario (formato y
 * contraste de texto). La paleta por defecto se guarda como NULL, así
 * "Restaurar" deja el club siguiendo `@theme` y no una copia de sus valores.
 */
export async function guardarPaletaClub(entrada: unknown): Promise<ResultadoGuardarPaleta> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' }

  const autorizado = await conTransaccion((client) => comprobarPermiso(client, 'gestionarClub'), usuarioId)
  if (!autorizado) return { ok: false, error: 'No tienes permiso para cambiar la apariencia del club.' }

  const validacion = validarPaleta(entrada)
  if (!validacion.ok) return { ok: false, error: validacion.error, errores: validacion.errores }
  const { paleta } = validacion

  try {
    await conTransaccion(async (client) => {
      // La policy "Solo admin gestiona clubes" (es_admin()) es la barrera de
      // la base de datos; el permiso de arriba, la de la aplicación.
      const { rowCount } = await client.query(`update clubes set paleta = $1`, [
        esPaletaPorDefecto(paleta) ? null : JSON.stringify(paleta),
      ])
      if (rowCount !== 1) throw new Error('clubes: fila no actualizada')
    }, usuarioId)
  } catch (error) {
    console.error('guardarPaletaClub:', datosSeguros(error))
    return { ok: false, error: 'No se han podido guardar los cambios. Inténtalo de nuevo.' }
  }

  // Todas las pantallas leen la paleta desde el layout raíz.
  revalidatePath('/', 'layout')
  return { ok: true, paleta }
}
