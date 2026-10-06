import { enlaceComoLlegar } from '@/lib/mapas/enlaceComoLlegar'

export type DatosLugarPartido = {
  esLocal: boolean
  pabellonNombre?: string | null
  canchaNombre?: string | null
  /** Texto libre: pabellón rival de visitante, o el del proveedor en un local sincronizado. */
  lugar?: string | null
}

/**
 * Texto del lugar de un partido, igual en todas las ventanas (feature #634).
 * De local siempre lleva el prefijo "Local" — antes un partido local con
 * cancha era indistinguible de uno de visitante, y uno sincronizado
 * (sin `eventos.cancha_id`) salía "Local" a secas o sin lugar —, seguido de
 * pabellón · cancha propios o, si no tiene cancha asignada, del `lugar` que
 * trae el proveedor. De visitante, el `lugar` tal cual (`null` si no hay).
 */
export function textoLugarPartido({ esLocal, pabellonNombre, canchaNombre, lugar }: DatosLugarPartido): string | null {
  if (!esLocal) return lugar?.trim() || null
  const instalacion = [pabellonNombre, canchaNombre].filter(Boolean).join(' · ') || lugar?.trim()
  return instalacion ? `Local · ${instalacion}` : 'Local'
}

/**
 * Enlace "Ver en Google Maps"/"Cómo llegar" de un partido: de local, la
 * dirección del pabellón propio; si no hay pabellón propio (local
 * sincronizado, feature #634) o es de visitante, `direccion`/`lugar` del
 * partido.
 */
export function enlaceMapsPartido(
  partido: DatosLugarPartido & { pabellonDireccion?: string | null; direccion?: string | null }
): string | null {
  if (partido.esLocal && partido.pabellonNombre) {
    return enlaceComoLlegar(partido.pabellonDireccion ?? null, partido.pabellonNombre)
  }
  return enlaceComoLlegar(partido.direccion ?? null, partido.lugar ?? null)
}
