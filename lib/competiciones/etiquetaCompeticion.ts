export type CompeticionParaEtiqueta = {
  nombre: string | null
  categoria: string | null
  genero: string | null
  division: string | null
  grupo: string | null
  /** Tipo de competición del proveedor (issue #501), p. ej. "Federadas"/"Copa CAM" en FMVB — ausente o `null` para manual/proveedores sin el dato. */
  tipoCompeticion?: string | null
}

/**
 * Etiqueta legible de una competición (issue #359): `nombre` si lo hay
 * (proveedor "Manual"), si no la combinación categoría/género/división/grupo
 * que trae el catálogo del proveedor. Extraída de
 * `app/admin/temporadas/[id]/CompeticionesDeTemporada.tsx` (issue #363; retirado en la #754) para
 * poder reutilizarla desde `lib/competiciones/obtenerClasificaciones.ts` sin
 * que un módulo de `lib/` importe de `app/`.
 *
 * Issue #513: se antepone `tipoCompeticion` cuando lo hay, incluso si la
 * competición tiene `nombre` propio — si no, dos competiciones de tipos
 * distintos (p. ej. "Federadas" y "Copa CAM" en FMVB) vuelven a ser
 * indistinguibles en cuanto alguien les pone un nombre, que es justo lo que
 * la propia issue #501 quería evitar.
 */
export function etiquetaCompeticion(c: CompeticionParaEtiqueta): string {
  const base = c.nombre || [c.categoria, c.genero, c.division, c.grupo].filter(Boolean).join(' · ') || 'Sin datos'
  return c.tipoCompeticion ? `${c.tipoCompeticion} · ${base}` : base
}
