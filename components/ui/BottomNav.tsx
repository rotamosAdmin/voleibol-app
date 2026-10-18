'use client'

import { ReactNode } from 'react'
import Link from 'next/link'
import { useHrefActivo } from '@/lib/design/useHrefActivo'
import BotonPrivacidad from '@/components/ui/BotonPrivacidad'

type BottomNavItem = {
  href: string
  label: string
  /** Icono ya renderizado (p. ej. `<Home size={20} strokeWidth={2.25} />`) — nunca la referencia al componente: cruzar el límite Server/Client de Next.js con un componente Lucide como dato de prop (en vez de como elemento) revienta con "Only plain objects can be passed to Client Components". */
  icon: ReactNode
  /** Feature #863: en lugar de navegar a `href`, abre la política de privacidad en una modal. */
  modal?: 'privacidad'
}

type BottomNavProps = {
  items: BottomNavItem[]
}

/**
 * Navegación inferior fija de móvil — ver docs/DESIGN.md §21. Sustituye a
 * TopTabs o al sidebar (Admin, y Entrenador desde la issue #565) por debajo
 * del breakpoint md; layout/AppLayout decide cuál montar. Reutiliza la misma lógica de ruta activa que TopTabs
 * (useHrefActivo) para no duplicar estado de navegación.
 */
// Columnas por nº de items — solo Entrenador usa 4 hoy (docs/DESIGN.md
// §BottomNavigation); deportista/tutor con doble rol (issue #305) usa 2. Mapa
// de clases literales porque Tailwind no genera `grid-cols-${n}` dinámico.
const COLUMNAS: Record<number, string> = {
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
}

export default function BottomNav({ items }: BottomNavProps) {
  const hrefActivo = useHrefActivo(items.map((item) => item.href))

  return (
    <nav
      className={`fixed inset-x-0 bottom-0 z-10 grid h-16 ${COLUMNAS[items.length] ?? 'grid-cols-4'} border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]`}
    >
      {items.map((item) => {
        const activo = item.href === hrefActivo
        const contenido = (
          <>
            {item.icon}
            <span className="whitespace-nowrap text-[11px] font-medium font-body">{item.label}</span>
          </>
        )
        if (item.modal === 'privacidad') {
          return (
            <BotonPrivacidad key={item.href} className="flex flex-col items-center justify-center gap-1 text-text-secondary">
              {contenido}
            </BotonPrivacidad>
          )
        }
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`flex flex-col items-center justify-center gap-1 ${
              activo ? 'text-club' : 'text-text-secondary'
            }`}
          >
            {contenido}
          </Link>
        )
      })}
    </nav>
  )
}
