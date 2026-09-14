import { ReactNode } from 'react'
import AppHeader from '@/components/ui/AppHeader'
import TopTabs from '@/components/ui/TopTabs'
import BottomNav from '@/components/ui/BottomNav'

type Tab = {
  href: string
  label: string
}

type TabMobile = {
  href: string
  label: string
  /** Icono ya renderizado — ver el comentario de BottomNav sobre por qué no puede ser la referencia al componente. */
  icon: ReactNode
}

type AppLayoutProps = {
  nombreClub: string
  nombre?: string
  acciones?: ReactNode
  tabs?: Tab[]
  /**
   * Accesos de BottomNav (ver docs/DESIGN.md §21) — misma navegación que
   * `tabs`, pero con la etiqueta corta e icono que exige el espacio de una
   * columna de móvil. No es una alternativa a `tabs`: ambas se pasan
   * juntas para la misma sección (Entrenador) y AppLayout decide cuál
   * mostrar según el breakpoint (`md`), por CSS y no por JS — igual que ya
   * hace WeekGrid con WeekGridDesktop/WeekGridMobile — para no parpadear
   * al hidratar.
   */
  tabsMobile?: TabMobile[]
  /**
   * Navegación lateral del panel de Administrador — ver docs/DESIGN.md §9.
   * Alternativa a `tabs`/`tabsMobile` (Entrenador): Admin nunca usa
   * TopTabs ni BottomNav, en desktop ni en móvil.
   */
  sidebar?: ReactNode
  children: ReactNode
}

/**
 * Estructura maestra de las pantallas autenticadas — ver docs/DESIGN.md §7:
 * cabecera verde institucional, navegación horizontal, contenido marfil.
 * Ninguna pantalla debería volver a montar su propia cabecera a mano.
 */
export default function AppLayout({ nombreClub, nombre, acciones, tabs, tabsMobile, sidebar, children }: AppLayoutProps) {
  const conBottomNav = !sidebar && !!tabsMobile && tabsMobile.length > 0

  return (
    <div className="min-h-screen bg-marfil">
      <AppHeader nombreClub={nombreClub} nombre={nombre} acciones={acciones} />
      {tabs && tabs.length > 0 && (
        <div className="hidden md:block">
          <TopTabs tabs={tabs} />
        </div>
      )}
      {sidebar ? (
        <div className="flex">
          <aside className="w-56 shrink-0 border-r border-line bg-surface p-4">{sidebar}</aside>
          <main className="flex-1 p-4 md:p-6">{children}</main>
        </div>
      ) : (
        <main className={`p-4 md:p-6 ${conBottomNav ? 'pb-24' : ''}`}>{children}</main>
      )}
      {conBottomNav && (
        <div className="md:hidden">
          <BottomNav items={tabsMobile!} />
        </div>
      )}
    </div>
  )
}
