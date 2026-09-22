export type CompeticionParaEtiqueta = {
  nombre: string | null
  categoria: string | null
  genero: string | null
  division: string | null
  grupo: string | null
}

/**
 * Etiqueta legible de una competición (issue #359): `nombre` si lo hay
 * (proveedor "Manual"), si no la combinación categoría/género/división/grupo
 * que trae el catálogo del proveedor. Extraída de
 * `app/admin/temporadas/[id]/CompeticionesDeTemporada.tsx` (issue #363) para
 * poder reutilizarla desde `lib/competiciones/obtenerClasificaciones.ts` sin
 * que un módulo de `lib/` importe de `app/`.
 */
export function etiquetaCompeticion(c: CompeticionParaEtiqueta): string {
  if (c.nombre) return c.nombre
  return [c.categoria, c.genero, c.division, c.grupo].filter(Boolean).join(' · ') || 'Sin datos'
}
