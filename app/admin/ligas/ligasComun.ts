import { refresh, revalidatePath } from 'next/cache'
import type { PoolClient } from 'pg'
import { accionConPermiso, type OpcionesAccion } from '@/lib/actions/accion'
import { type ErroresColoresLiga } from '@/lib/ligas/coloresLiga'
import { type ErroresReglasLiga } from '@/lib/ligas/reglasLiga'
import { esUuid } from '@/lib/validacion'

export type ResultadoLiga =
  | { ok: true }
  | { ok: false; error: string; errores?: ErroresReglasLiga & ErroresColoresLiga & { nombre?: string; logo?: string } }

export const ERROR_GENERICO = 'No se han podido guardar los cambios. Inténtalo de nuevo.'

/** Las ligas las gestiona quien tiene `gestionarDeportivo` (admin y director técnico). */
export const ERROR_SIN_PERMISO_LIGAS = 'No tienes permiso para gestionar las ligas.'

/** Opciones de `accionConPermiso` de las acciones de ligas; `contexto` es el texto del log. */
export function opcionesLigas(contexto: string): OpcionesAccion {
  return { contexto, errorSinPermiso: ERROR_SIN_PERMISO_LIGAS }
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
  if (!ids.every((id) => esUuid(id))) return { ok: false, error: 'La edición ya no existe. Recarga la página.' }
  const resultado = await accionConPermiso('gestionarDeportivo', escribir, opcionesLigas('Error al escribir en la edición de la liga:'))
  if (!resultado.ok) return resultado
  revalidar()
  return { ok: true }
}
