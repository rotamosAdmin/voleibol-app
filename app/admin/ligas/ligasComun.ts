import { refresh, revalidatePath } from 'next/cache'
import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { autorizarPermiso } from '@/lib/actions/accion'
import { type ErroresReglasLiga } from '@/lib/ligas/reglasLiga'
import { esUuid } from '@/lib/validacion'

export type ResultadoLiga =
  | { ok: true }
  | { ok: false; error: string; errores?: ErroresReglasLiga & { nombre?: string; logo?: string } }

export const ERROR_GENERICO = 'No se han podido guardar los cambios. Inténtalo de nuevo.'

/** Usuario con `gestionarDeportivo` (admin y director técnico), o el error que devolver. */
export function autorizar() {
  return autorizarPermiso('gestionarDeportivo', 'No tienes permiso para gestionar las ligas.')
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
  if (!ids.every((id) => esUuid(id))) return { ok: false, error: 'La edición ya no existe. Recarga la página.' }
  try {
    const resultado = await conTransaccion(escribir, autorizacion.usuarioId)
    if (!resultado.ok) return resultado
  } catch {
    return { ok: false, error: ERROR_GENERICO }
  }
  revalidar()
  return { ok: true }
}
