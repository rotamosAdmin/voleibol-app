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

  return (
    <nav className="flex gap-6 border-b border-line bg-surface px-4 md:px-6">
      {tabs.map((tab) => {
        const activo = pathname === tab.href || pathname.startsWith(`${tab.href}/`)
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
