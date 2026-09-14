import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Home } from 'lucide-react'
import AppLayout from '@/layout/AppLayout'

// Cubre la issue #228: AppLayout decide qué navegación montar según el
// breakpoint por CSS (hidden md:block / md:hidden), no por JS — mismo
// patrón que WeekGrid con WeekGridDesktop/WeekGridMobile (docs/DESIGN.md
// §11) — y BottomNav nunca sustituye al sidebar de Admin.

vi.mock('next/navigation', () => ({
  usePathname: () => '/entrenador',
}))

const TABS = [{ href: '/entrenador', label: 'Inicio' }]
const TABS_MOBILE = [{ href: '/entrenador', label: 'Inicio', icon: <Home size={20} strokeWidth={2.25} /> }]

describe('AppLayout', () => {
  it('con tabs y tabsMobile, monta TopTabs oculto en móvil y BottomNav oculto en desktop', () => {
    render(
      <AppLayout nombreClub="Club Voleibol Collado Villalba" tabs={TABS} tabsMobile={TABS_MOBILE}>
        <p>Contenido</p>
      </AppLayout>,
    )

    const enlacesInicio = screen.getAllByRole('link', { name: 'Inicio' })
    expect(enlacesInicio).toHaveLength(2)

    const [enlaceDesktop, enlaceMobile] = enlacesInicio
    expect(enlaceDesktop.closest('nav')?.parentElement).toHaveClass('hidden', 'md:block')
    expect(enlaceMobile.closest('nav')?.parentElement).toHaveClass('md:hidden')
  })

  it('sin tabsMobile, no monta BottomNav', () => {
    render(
      <AppLayout nombreClub="Club Voleibol Collado Villalba" tabs={TABS}>
        <p>Contenido</p>
      </AppLayout>,
    )

    expect(screen.getAllByRole('link', { name: 'Inicio' })).toHaveLength(1)
  })

  it('con sidebar, ignora tabsMobile: nunca aparece BottomNav en el panel de Admin', () => {
    render(
      <AppLayout nombreClub="Club Voleibol Collado Villalba" sidebar={<p>Menú lateral</p>} tabsMobile={TABS_MOBILE}>
        <p>Contenido</p>
      </AppLayout>,
    )

    expect(screen.queryByRole('link', { name: 'Inicio' })).not.toBeInTheDocument()
    expect(screen.getByText('Menú lateral')).toBeInTheDocument()
  })
})
