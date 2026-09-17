import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import AppHeader from '@/components/ui/AppHeader'

// Cubre la issue #241 (Fase 0 de la #239): el nombre del club llega como
// dato (prop `nombreClub`, resuelto en servidor desde la tabla `clubes`) en
// vez de estar escrito a mano en el componente.

describe('AppHeader', () => {
  it('pinta el nombre del club recibido como prop, no un texto fijo', () => {
    render(<AppHeader nombreClub="Club Voleibol Collado Villalba" />)

    expect(screen.getByText('Club Voleibol')).toBeInTheDocument()
    expect(screen.getByText('Collado Villalba')).toBeInTheDocument()
  })

  it('con otro club, refleja el nombre nuevo (no queda "Collado Villalba" hardcodeado)', () => {
    render(<AppHeader nombreClub="Club Voleibol Majadahonda" />)

    expect(screen.getByText('Club Voleibol')).toBeInTheDocument()
    expect(screen.getByText('Majadahonda')).toBeInTheDocument()
    expect(screen.queryByText('Collado Villalba')).not.toBeInTheDocument()
  })

  // Issue #321: botón hamburguesa que pliega el AdminSidebar — igual que
  // el de notificaciones, solo aparece si el llamador pasa un handler real.
  it('sin onToggleSidebar, no muestra el botón de menú', () => {
    render(<AppHeader nombreClub="Club Voleibol Collado Villalba" />)

    expect(screen.queryByRole('button', { name: 'Plegar u expandir el menú' })).not.toBeInTheDocument()
  })

  it('con onToggleSidebar, muestra el botón y dispara el handler al pulsarlo', () => {
    const onToggleSidebar = vi.fn()
    render(<AppHeader nombreClub="Club Voleibol Collado Villalba" onToggleSidebar={onToggleSidebar} />)

    fireEvent.click(screen.getByRole('button', { name: 'Plegar u expandir el menú' }))
    expect(onToggleSidebar).toHaveBeenCalledTimes(1)
  })
})
