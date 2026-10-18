'use client'

import { ReactNode } from 'react'
import Link from 'next/link'
import { useHrefActivo } from '@/lib/design/useHrefActivo'
import BotonPrivacidad from '@/components/ui/BotonPrivacidad'

type AdminSidebarItem = {
  href: string
  label: string
  /** Icono ya renderizado — mismo motivo que BottomNav (ver su comentario). */
  icon: ReactNode
  /** Feature #863: en lugar de navegar a `href`, abre la política de privacidad en una modal. */
  modal?: 'privacidad'
}

type AdminSidebarProps = {
  items: AdminSidebarItem[]
  /**
   * Bloque final separado por una línea y con su propio rótulo en
   * mayúsculas (feature #670, mockup `Identidad_Desktop.png`: "Administración"
   * › Ajustes). Sin items, no se pinta nada (ni el separador).
   */
  seccion?: { titulo: string; items: AdminSidebarItem[] }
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
export default function AdminSidebar({ items, seccion }: AdminSidebarProps) {
  const itemsSeccion = seccion?.items ?? []
  const hrefActivo = useHrefActivo([...items, ...itemsSeccion].map((item) => item.href))

  const lista = (elementos: AdminSidebarItem[]) => (
    <ul className="space-y-1">
      {elementos.map((item) => {
        const activo = item.href === hrefActivo
        const contenido = (
          <>
            <span className="shrink-0">{item.icon}</span>
            <span className="min-w-0 text-left leading-tight group-data-[colapsado=true]/sidebar:hidden">{item.label}</span>
          </>
        )
        return (
          <li key={item.href}>
            {item.modal === 'privacidad' ? (
              <BotonPrivacidad title={item.label} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-body text-ink hover:bg-marfil">
                {contenido}
              </BotonPrivacidad>
            ) : (
              <Link
                href={item.href}
                title={item.label}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-body ${
                  activo ? 'bg-club/10 text-club' : 'text-ink hover:bg-marfil'
                }`}
              >
                {contenido}
              </Link>
            )}
          </li>
        )
      })}
    </ul>
  )

  return (
    <nav>
      {lista(items)}
      {seccion && itemsSeccion.length > 0 && (
        <div className="mt-4 border-t border-line pt-4">
          <p className="mb-2 px-3 font-body text-xs font-medium uppercase tracking-wide text-text-secondary group-data-[colapsado=true]/sidebar:hidden">
            {seccion.titulo}
          </p>
          {lista(itemsSeccion)}
        </div>
      )}
    </nav>
  )
}
