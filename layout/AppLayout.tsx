import { ReactNode } from 'react'
import AppHeader from '@/components/ui/AppHeader'
import TopTabs from '@/components/ui/TopTabs'

type Tab = {
  href: string
  label: string
}

type AppLayoutProps = {
  nombreClub: string
  nombre?: string
  acciones?: ReactNode
  tabs?: Tab[]
  /**
   * Navegación lateral del panel de Administrador — ver docs/DESIGN.md §9.
   * Alternativa a `tabs` (Entrenador): ambas comparten AppHeader, pero
   * Admin nunca usa TopTabs.
   */
  sidebar?: ReactNode
  children: ReactNode
}

/**
 * Estructura maestra de las pantallas autenticadas — ver docs/DESIGN.md §7:
 * cabecera verde institucional, navegación horizontal, contenido marfil.
 * Ninguna pantalla debería volver a montar su propia cabecera a mano.
 */
export default function AppLayout({ nombreClub, nombre, acciones, tabs, sidebar, children }: AppLayoutProps) {
  return (
    <div className="min-h-screen bg-marfil">
      <AppHeader nombreClub={nombreClub} nombre={nombre} acciones={acciones} />
      {tabs && tabs.length > 0 && <TopTabs tabs={tabs} />}
      {sidebar ? (
        <div className="flex">
          <aside className="w-56 shrink-0 border-r border-line bg-surface p-4">{sidebar}</aside>
          <main className="flex-1 p-4 md:p-6">{children}</main>
        </div>
      ) : (
        <main className="p-4 md:p-6">{children}</main>
      )}
    </div>
  )
}
