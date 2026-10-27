'use client'

import { ReactNode, useState } from 'react'
import AppHeader from '@/components/ui/AppHeader'
import type { Club } from '@/lib/club'
import type { UsuarioCabecera } from '@/lib/cuentaPropia'
import TopTabs from '@/components/ui/TopTabs'
import BottomNav from '@/components/ui/BottomNav'
import AvisoInstalarApp from '@/components/ui/AvisoInstalarApp'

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
  club: Pick<Club, 'nombre' | 'nombreCorto' | 'escudoUrl'>
  /** Perfil de la cabecera (`MenuUsuario`, feature #723). */
  usuario?: UsuarioCabecera
  acciones?: ReactNode
  tabs?: Tab[]
  /**
   * Accesos de BottomNav (ver docs/DESIGN.md §21) — misma navegación que
   * `tabs`/`sidebar`, pero con la etiqueta corta e icono que exige el
   * espacio de una columna de móvil. No es una alternativa a ellos: se
   * pasan juntos para la misma sección (Admin y Entrenador con `sidebar`)
   * y AppLayout decide cuál mostrar según el breakpoint (`md`), por CSS y
   * no por JS — igual que ya hace WeekGrid con
   * WeekGridDesktop/WeekGridMobile — para no parpadear al hidratar.
   */
  tabsMobile?: TabMobile[]
  /**
   * Navegación lateral de Administrador y, desde la issue #565, de
   * Entrenador — ver docs/DESIGN.md §9.
   * Desktop/tablet: sidebar plegable (issue #321), nunca TopTabs. Móvil:
   * ya no es excluyente con `tabsMobile` — el sidebar se oculta y
   * `tabsMobile` monta BottomNav, igual que Entrenador (antes Admin no
   * usaba BottomNav en ningún breakpoint; ese comportamiento cambió con
   * la issue #321).
   */
  sidebar?: ReactNode
  /**
   * Línea final bajo el contenido — hoy, el enlace a la política de
   * privacidad de Deportista/Familia (feature #577), que no tienen sidebar
   * ni "Más" donde ponerlo y cuyo BottomNav ya va lleno en el caso
   * deportista+tutor.
   */
  pie?: ReactNode
  /**
   * Franja de patrocinadores al final del contenido, antes de `pie`
   * (feature #815): los layouts pasan `PatrocinadoresPie` en su propio
   * `Suspense`. En el flujo de `<main>`, no fija: en móvil queda por encima
   * del BottomNav gracias al `pb-24` de `<main>`. La línea separadora la
   * pone el propio componente, que sin patrocinadores no pinta nada.
   */
  patrocinadores?: ReactNode
  children: ReactNode
}

/**
 * Estructura maestra de las pantallas autenticadas — ver docs/DESIGN.md §7:
 * cabecera verde institucional, navegación horizontal, contenido marfil.
 * Ninguna pantalla debería volver a montar su propia cabecera a mano.
 */
export default function AppLayout({ club, usuario, acciones, tabs, tabsMobile, sidebar, pie, patrocinadores, children }: AppLayoutProps) {
  const [sidebarColapsado, setSidebarColapsado] = useState(false)
  const conBottomNav = !!tabsMobile && tabsMobile.length > 0
  const contenido = (
    <>
      {children}
      {patrocinadores}
      {pie && <div className="mt-10 flex justify-center border-t border-line pt-4">{pie}</div>}
    </>
  )

  return (
    <div className="flex min-h-screen flex-col bg-marfil">
      <AppHeader
        club={club}
        usuario={usuario}
        acciones={acciones}
        onToggleSidebar={sidebar ? () => setSidebarColapsado((v) => !v) : undefined}
      />
      <AvisoInstalarApp className="mx-4 mt-3" />
      {tabs && tabs.length > 0 && (
        <div className="hidden md:block">
          <TopTabs tabs={tabs} />
        </div>
      )}
      {sidebar ? (
        <div className="flex flex-1">
          <aside
            data-colapsado={sidebarColapsado}
            className={`group/sidebar hidden shrink-0 overflow-hidden border-r border-line bg-surface p-4 transition-[width] md:block ${
              sidebarColapsado ? 'w-16' : 'w-56'
            }`}
          >
            {sidebar}
          </aside>
          <main className={`min-w-0 flex-1 p-4 md:p-6 ${conBottomNav ? 'pb-24 md:pb-6' : ''}`}>{contenido}</main>
        </div>
      ) : (
        <main className={`p-4 md:p-6 ${conBottomNav ? 'pb-24' : ''}`}>{contenido}</main>
      )}
      {conBottomNav && (
        <div className="md:hidden">
          <BottomNav items={tabsMobile!} />
        </div>
      )}
    </div>
  )
}
