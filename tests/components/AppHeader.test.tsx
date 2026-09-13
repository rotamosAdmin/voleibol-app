import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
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
})
