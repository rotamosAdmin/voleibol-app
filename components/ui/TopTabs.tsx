'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

type Tab = {
  href: string
  label: string
}

type TopTabsProps = {
  tabs: Tab[]
}

/**
 * Navegación horizontal con indicador inferior verde — ver docs/DESIGN.md
 * §9. Sin píldoras.
 */
export default function TopTabs({ tabs }: TopTabsProps) {
  const pathname = usePathname()
  // El href activo es el más específico que encaje (mayor longitud), no
  // "el primero que haga match" — si no, un tab raíz como '/entrenador'
  // (issue #203, comprobación manual: hacía falta un tab "Inicio" para
  // volver) se quedaría también marcado activo en '/entrenador/cuadrante',
  // porque esa ruta también empieza por '/entrenador/'.
  const hrefActivo = [...tabs]
    .sort((a, b) => b.href.length - a.href.length)
    .find((tab) => pathname === tab.href || pathname.startsWith(`${tab.href}/`))?.href

  return (
    <nav className="flex gap-6 border-b border-line bg-surface px-4 md:px-6">
      {tabs.map((tab) => {
        const activo = tab.href === hrefActivo
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`border-b-2 py-3 text-sm font-medium font-body uppercase tracking-wide transition-colors ${
              activo ? 'border-club text-ink' : 'border-transparent text-text-secondary hover:text-ink'
            }`}
          >
            {tab.label}
          </Link>
        )
      })}
    </nav>
  )
}
