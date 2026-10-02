import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import AuthLayout from '@/layout/AuthLayout'

// Cubre la issue #241 (Fase 0 de la #239): el nombre del club llega como
// dato (prop `nombreClub`) en vez de estar escrito a mano dos veces
// (paneles desktop/mobile) en el componente.

describe('AuthLayout', () => {
  it('pinta el nombre del club recibido como prop en los dos paneles (desktop y mobile)', () => {
    render(<AuthLayout nombreClub="Club Voleibol Collado Villalba">contenido</AuthLayout>)

    expect(screen.getAllByText('Club Voleibol')).toHaveLength(2)
    expect(screen.getAllByText('Collado Villalba')).toHaveLength(2)
  })

  it('con otro club, refleja el nombre nuevo (no queda "Collado Villalba" hardcodeado)', () => {
    render(<AuthLayout nombreClub="Club Voleibol Majadahonda">contenido</AuthLayout>)

    expect(screen.getAllByText('Majadahonda')).toHaveLength(2)
    expect(screen.queryByText('Collado Villalba')).not.toBeInTheDocument()
  })

  // Feature #577 (art. 13 RGPD): se informa antes de tener cuenta, así que
  // las 4 pantallas previas al login enlazan la política.
  it('enlaza la política de privacidad', () => {
    render(<AuthLayout nombreClub="Club Voleibol Collado Villalba">contenido</AuthLayout>)

    expect(screen.getByRole('link', { name: 'Política de privacidad' })).toHaveAttribute('href', '/privacidad')
  })
})
