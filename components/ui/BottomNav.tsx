'use client'

import { ReactNode } from 'react'
import Link from 'next/link'
import { useHrefActivo } from '@/lib/design/useHrefActivo'

type BottomNavItem = {
  href: string
  label: string
  /** Icono ya renderizado (p. ej. `<Home size={20} strokeWidth={2.25} />`) — nunca la referencia al componente: cruzar el límite Server/Client de Next.js con un componente Lucide como dato de prop (en vez de como elemento) revienta con "Only plain objects can be passed to Client Components". */
  icon: ReactNode
}

type BottomNavProps = {
  items: BottomNavItem[]
}

/**
 * Navegación inferior fija de móvil — ver docs/DESIGN.md §21. Sustituye a
 * TopTabs por debajo del breakpoint md; layout/AppLayout decide cuál de
 * las dos montar. Reutiliza la misma lógica de ruta activa que TopTabs
 * (useHrefActivo) para no duplicar estado de navegación.
 */
export default function BottomNav({ items }: BottomNavProps) {
  const hrefActivo = useHrefActivo(items.map((item) => item.href))

  return (
    <nav className="fixed inset-x-0 bottom-0 z-10 grid h-16 grid-cols-4 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
      {items.map((item) => {
        const activo = item.href === hrefActivo
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`flex flex-col items-center justify-center gap-1 ${
              activo ? 'text-club' : 'text-text-secondary'
            }`}
          >
            {item.icon}
            <span className="whitespace-nowrap text-[11px] font-medium font-body">{item.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
