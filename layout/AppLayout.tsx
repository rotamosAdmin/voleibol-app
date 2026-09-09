import { ReactNode } from 'react'
import AppHeader from '@/components/ui/AppHeader'
import TopTabs from '@/components/ui/TopTabs'

type Tab = {
  href: string
  label: string
}

type AppLayoutProps = {
  nombre?: string
  acciones?: ReactNode
  tabs?: Tab[]
  children: ReactNode
}

/**
 * Estructura maestra de las pantallas autenticadas — ver docs/DESIGN.md §7:
 * cabecera verde institucional, navegación horizontal, contenido marfil.
 * Ninguna pantalla debería volver a montar su propia cabecera a mano.
 */
export default function AppLayout({ nombre, acciones, tabs, children }: AppLayoutProps) {
  return (
    <div className="min-h-screen bg-marfil">
      <AppHeader nombre={nombre} acciones={acciones} />
      {tabs && tabs.length > 0 && <TopTabs tabs={tabs} />}
      <main className="p-4 md:p-6">{children}</main>
    </div>
  )
}
