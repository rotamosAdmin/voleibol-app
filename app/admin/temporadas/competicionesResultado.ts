import { enlaceSiFaltanDatos } from '@/lib/competiciones/contextoOrganizador'
import type { ContextoOrganizador } from '@/lib/competiciones/proveedores/CompetitionProvider'

/**
 * `enlace` (feature #751): la temporada en la que completar los datos del
 * club del organizador, cuando el error es que faltan — para el «Ir a la
 * temporada» de las pantallas que no son esa temporada.
 */
export type ResultadoCompeticiones = { ok: true } | { ok: false; error: string; enlace?: string }

/** Añade `enlace` a un resultado fallido si el motivo puede ser que faltan los datos del organizador. */
export function conEnlace(
  resultado: { ok: true } | { ok: false; error: string },
  adaptador: string,
  contexto: ContextoOrganizador | null
): ResultadoCompeticiones {
  if (resultado.ok) return resultado
  const enlace = enlaceSiFaltanDatos(adaptador, contexto)
  return enlace ? { ...resultado, enlace } : resultado
}

export const ERROR_NO_ADMIN = 'Solo un administrador puede hacer esto.'
