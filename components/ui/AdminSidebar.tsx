'use client'

import { ReactNode } from 'react'
import Link from 'next/link'
import { useHrefActivo } from '@/lib/design/useHrefActivo'

type AdminSidebarItem = {
  href: string
  label: string
  /** Icono ya renderizado — mismo motivo que BottomNav (ver su comentario). */
  icon: ReactNode
}

type AdminSidebarProps = {
  items: AdminSidebarItem[]
}

/**
 * Sidebar de Administración — ver docs/DESIGN.md §6. Reutilizado tal cual
 * por Entrenador desde la issue #565 (mismo componente y tamaño, sin
 * variante propia). Regla contractual:
 * fondo blanco, separador derecho gris, elemento activo verde suave, nunca
 * sidebar oscuro.
 *
 * El colapso a carril de solo iconos (issue #321) lo decide `AppLayout` por
 * CSS, no por prop: el `<aside>` que envuelve este componente lleva
 * `data-colapsado` y la clase `group/sidebar`, y aquí las etiquetas se
 * ocultan con `group-data-[colapsado=true]/sidebar:hidden` — así este
 * componente no necesita saber si está colapsado ni cruzar ese estado
 * desde `app/admin/layout.tsx`/`app/entrenador/layout.tsx` (Server
 * Components) hasta `AppLayout`
 * ('use client').
 *
 * Etiquetas largas ("Entrenamiento puntual", Entrenador — issue #565)
 * pasan a dos líneas en vez de truncarse, decisión explícita del usuario.
 */
export default function AdminSidebar({ items }: AdminSidebarProps) {
  const hrefActivo = useHrefActivo(items.map((item) => item.href))

  return (
    <nav>
      <ul className="space-y-1">
        {items.map((item) => {
          const activo = item.href === hrefActivo
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                title={item.label}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-body ${
                  activo ? 'bg-club/10 text-club' : 'text-ink hover:bg-marfil'
                }`}
              >
                <span className="shrink-0">{item.icon}</span>
                <span className="min-w-0 leading-tight group-data-[colapsado=true]/sidebar:hidden">{item.label}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
