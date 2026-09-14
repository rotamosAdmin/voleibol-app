'use client'

import { usePathname } from 'next/navigation'

/**
 * Href activo entre una lista de rutas de navegación — el más específico
 * que encaje (mayor longitud), no "el primero que haga match": si no, una
 * ruta raíz como '/entrenador' se marcaría activa también en
 * '/entrenador/cuadrante', que también empieza por '/entrenador/'.
 * Compartido por TopTabs y BottomNav (docs/DESIGN.md §21) para no duplicar
 * la lógica entre ambos.
 */
export function useHrefActivo(hrefs: string[]): string | undefined {
  const pathname = usePathname()
  return [...hrefs]
    .sort((a, b) => b.length - a.length)
    .find((href) => pathname === href || pathname.startsWith(`${href}/`))
}
