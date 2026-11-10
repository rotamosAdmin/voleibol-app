'use client'

import type { ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import SegmentTabs from '@/components/ui/SegmentTabs'

export type OpcionArea = { id: string; etiqueta: string; href: string; icono: ReactNode }

/**
 * Selector de área de una persona con varios roles (feature #613): Entrenador
 * / Mi actividad / Familia, como `SegmentTabs` `variante="bloque"` con
 * enlaces. Solo con más de un área. En desktop/tablet va en todas las
 * pantallas del área; en móvil, solo en su pantalla de inicio (`href` de la
 * activa), para no restar altura al resto: dentro se vuelve al inicio con el
 * `BottomNav`.
 */
export default function SelectorArea({ opciones, activa }: { opciones: OpcionArea[]; activa: string }) {
  const pathname = usePathname()
  if (opciones.length < 2) return null

  const enInicio = opciones.find((opcion) => opcion.id === activa)?.href === pathname
  return (
    <nav aria-label="Cambiar de área" className={`mb-6 ${enInicio ? '' : 'hidden md:block'}`}>
      <SegmentTabs opciones={opciones} activa={activa} variante="bloque" />
    </nav>
  )
}
