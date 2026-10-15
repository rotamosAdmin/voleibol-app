import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Home } from 'lucide-react'
import AppLayout from '@/layout/AppLayout'

const CLUB = { nombre: 'Club Voleibol Collado Villalba', nombreCorto: 'Collado Villalba', escudoUrl: '/escudo.png' }

// Cubre la issue #228: AppLayout decide qué navegación montar según el
// breakpoint por CSS (hidden md:block / md:hidden), no por JS — mismo
// patrón que WeekGrid con WeekGridDesktop/WeekGridMobile (docs/DESIGN.md
// §11). Desde la issue #321, sidebar y tabsMobile ya no son excluyentes:
// en Admin el sidebar se oculta en móvil (hidden md:block) y tabsMobile
// monta BottomNav ahí — antes tabsMobile se ignoraba por completo cuando
// había sidebar, ese comportamiento cambió a propósito con esta issue.

vi.mock('next/navigation', () => ({
  usePathname: () => '/entrenador',
}))

const TABS = [{ href: '/entrenador', label: 'Inicio' }]
const TABS_MOBILE = [{ href: '/entrenador', label: 'Inicio', icon: <Home size={20} strokeWidth={2.25} /> }]

describe('AppLayout', () => {
  it('con tabs y tabsMobile, monta TopTabs oculto en móvil y BottomNav oculto en desktop', () => {
    render(
      <AppLayout club={CLUB} tabs={TABS} tabsMobile={TABS_MOBILE}>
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
      <AppLayout club={CLUB} tabs={TABS}>
        <p>Contenido</p>
      </AppLayout>,
    )

    expect(screen.getAllByRole('link', { name: 'Inicio' })).toHaveLength(1)
  })

  it('con sidebar y tabsMobile (Admin, issue #321), monta ambos: sidebar oculto en móvil, BottomNav oculto en desktop', () => {
    render(
      <AppLayout club={CLUB} sidebar={<p>Menú lateral</p>} tabsMobile={TABS_MOBILE}>
        <p>Contenido</p>
      </AppLayout>,
    )

    expect(screen.getByRole('link', { name: 'Inicio' })).toBeInTheDocument()
    const aside = screen.getByText('Menú lateral').closest('aside')
    expect(aside).toHaveClass('hidden', 'md:block')
    expect(screen.getByRole('link', { name: 'Inicio' }).closest('nav')?.parentElement).toHaveClass('md:hidden')
  })

  it('con sidebar, el botón hamburguesa del header pliega el sidebar a modo icono', () => {
    render(
      <AppLayout club={CLUB} sidebar={<p>Menú lateral</p>}>
        <p>Contenido</p>
      </AppLayout>,
    )

    const aside = screen.getByText('Menú lateral').closest('aside')!
    expect(aside).toHaveClass('w-56')
    expect(aside).toHaveAttribute('data-colapsado', 'false')

    fireEvent.click(screen.getByRole('button', { name: 'Plegar u expandir el menú' }))

    expect(aside).toHaveClass('w-16')
    expect(aside).toHaveAttribute('data-colapsado', 'true')
  })

  it('sin sidebar, no muestra el botón hamburguesa', () => {
    render(
      <AppLayout club={CLUB} tabs={TABS} tabsMobile={TABS_MOBILE}>
        <p>Contenido</p>
      </AppLayout>,
    )

    expect(screen.queryByRole('button', { name: 'Plegar u expandir el menú' })).not.toBeInTheDocument()
  })

  // Feature #577: Deportista/Familia no tienen sidebar ni "Más" — el enlace
  // a la política va en el pie, bajo el contenido.
  it('con pie, lo pinta dentro de main y debajo del contenido', () => {
    render(
      <AppLayout club={CLUB} tabs={TABS} pie={<a href="/privacidad">Política de privacidad</a>}>
        <p>Contenido</p>
      </AppLayout>,
    )

    const contenido = screen.getByText('Contenido')
    const pie = screen.getByRole('link', { name: 'Política de privacidad' })
    expect(contenido.compareDocumentPosition(pie) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(pie.closest('main')).not.toBeNull()
  })

  // Feature #815: franja de patrocinadores al final del contenido, antes del pie.
  it('con patrocinadores, los pinta dentro de main, tras el contenido y antes del pie', () => {
    render(
      <AppLayout
        club={CLUB}
        tabs={TABS}
        tabsMobile={TABS_MOBILE}
        patrocinadores={<section aria-label="Patrocinadores" />}
        pie={<a href="/privacidad">Política de privacidad</a>}
      >
        <p>Contenido</p>
      </AppLayout>,
    )

    const contenido = screen.getByText('Contenido')
    const franja = screen.getByRole('region', { name: 'Patrocinadores' })
    const pie = screen.getByRole('link', { name: 'Política de privacidad' })
    expect(franja.closest('main')).not.toBeNull()
    expect(contenido.compareDocumentPosition(franja) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(franja.compareDocumentPosition(pie) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
