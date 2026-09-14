'use client'

import Link from 'next/link'
import { useHrefActivo } from '@/lib/design/useHrefActivo'

type Tab = {
  href: string
  label: string
}

type TopTabsProps = {
  tabs: Tab[]
}

/**
 * Navegación horizontal con indicador inferior verde — ver docs/DESIGN.md
 * §9 y §21. Sin píldoras. Solo visible en desktop (≥ md) — en móvil la
 * navegación equivalente es BottomNav; layout/AppLayout decide cuál montar.
 */
export default function TopTabs({ tabs }: TopTabsProps) {
  const hrefActivo = useHrefActivo(tabs.map((tab) => tab.href))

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
