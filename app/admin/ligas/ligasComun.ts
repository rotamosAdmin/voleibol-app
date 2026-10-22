import { refresh, revalidatePath } from 'next/cache'
import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { type ErroresReglasLiga } from '@/lib/ligas/reglasLiga'

export type ResultadoLiga =
  | { ok: true }
  | { ok: false; error: string; errores?: ErroresReglasLiga & { nombre?: string; logo?: string } }

export const ERROR_GENERICO = 'No se han podido guardar los cambios. Inténtalo de nuevo.'
export const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Usuario con `gestionarDeportivo` (admin y director técnico), o el error que devolver. */
export async function autorizar(): Promise<{ ok: true; usuarioId: string } | { ok: false; error: string }> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.' }
  const autorizado = await conTransaccion((client) => comprobarPermiso(client, 'gestionarDeportivo'), usuarioId)
  if (!autorizado) return { ok: false, error: 'No tienes permiso para gestionar las ligas.' }
  return { ok: true, usuarioId }
}

/** La liga aparece también en «Organizadores» de Temporadas. Solo desde una Server Action: `refresh()` lanza fuera de ella. */
export function revalidar() {
  revalidatePath('/admin/ligas')
  revalidatePath('/admin/temporadas', 'layout')
  refresh()
}

export type ResultadoEdicionLiga = { ok: true } | { ok: false; error: string; errores?: Record<string, string> }

/** Ejecuta una escritura de la edición con permiso, id válido y transacción; revalida al terminar. */
export async function escribirEnEdicion(
  ids: string[],
  escribir: (client: PoolClient) => Promise<{ ok: true } | { ok: false; error: string }>
): Promise<ResultadoEdicionLiga> {
  const autorizacion = await autorizar()
  if (!autorizacion.ok) return autorizacion
  if (!ids.every((id) => RE_UUID.test(id))) return { ok: false, error: 'La edición ya no existe. Recarga la página.' }
  try {
    const resultado = await conTransaccion(escribir, autorizacion.usuarioId)
    if (!resultado.ok) return resultado
  } catch {
    return { ok: false, error: ERROR_GENERICO }
  }
  revalidar()
  return { ok: true }
}
