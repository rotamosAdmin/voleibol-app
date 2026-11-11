import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import AuthLayout from '@/layout/AuthLayout'
import { VERSION_APLICACION } from '@/lib/versionAplicacion'
import { version as versionPaquete } from '../../package.json'

const CLUB = { nombre: 'Club Voleibol Collado Villalba', nombreCorto: 'Collado Villalba', escudoUrl: '/escudo.png', loginImagenUrl: '/login-hero.png', zonaHoraria: 'Europe/Madrid' }
const OTRO_CLUB = { nombre: 'Club Voleibol Majadahonda', nombreCorto: 'Majadahonda', escudoUrl: '/escudo.png', loginImagenUrl: null, zonaHoraria: 'Europe/Madrid' }

// Cubre la issue #241 (Fase 0 de la #239): el nombre del club llega como
// dato (prop `nombreClub`) en vez de estar escrito a mano dos veces
// (paneles desktop/mobile) en el componente.

describe('AuthLayout', () => {
  it('pinta el nombre del club recibido como prop en los dos paneles (desktop y mobile)', () => {
    render(<AuthLayout club={CLUB}>contenido</AuthLayout>)

    expect(screen.getAllByText('Club Voleibol')).toHaveLength(2)
    expect(screen.getAllByText('Collado Villalba')).toHaveLength(2)
  })

  it('con otro club, refleja el nombre nuevo (no queda "Collado Villalba" hardcodeado)', () => {
    render(<AuthLayout club={OTRO_CLUB}>contenido</AuthLayout>)

    expect(screen.getAllByText('Majadahonda')).toHaveLength(2)
    expect(screen.queryByText('Collado Villalba')).not.toBeInTheDocument()
  })

  // Feature #577 (art. 13 RGPD): se informa antes de tener cuenta, así que
  // las 4 pantallas previas al login enlazan la política.
  // Feature #863: se abre en una modal, no en otra página.
  it('ofrece la política de privacidad como botón que abre una modal', () => {
    render(<AuthLayout club={CLUB}>contenido</AuthLayout>)

    expect(screen.getByRole('button', { name: 'Política de privacidad' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Política de privacidad' })).not.toBeInTheDocument()
  })

  // Feature #733: el nombre de la aplicación, discreto, junto a la política.
  it('muestra "Rotamos" en el pie, junto al enlace de privacidad', () => {
    render(<AuthLayout club={CLUB}>contenido</AuthLayout>)

    const pie = screen.getByRole('button', { name: 'Política de privacidad' }).closest('p')
    expect(pie).toHaveTextContent('Política de privacidad · Rotamos')
    expect(pie).toHaveClass('text-text-secondary')
  })

  // Feature #1075: el número de versión, bajo el pie, visible sin sesión.
  it('muestra el número de versión de package.json bajo la política de privacidad', () => {
    render(<AuthLayout club={CLUB}>contenido</AuthLayout>)

    const version = screen.getByText(`v${versionPaquete}`)
    expect(VERSION_APLICACION).toBe(versionPaquete)
    const pie = screen.getByRole('button', { name: 'Política de privacidad' }).closest('p')
    expect(pie?.nextElementSibling).toBe(version)
    expect(version).toHaveClass('text-text-secondary')
  })

  // Feature #672: escudo e imagen del panel foto salen de Ajustes › Identidad.
  it('usa el escudo y la imagen de login del club', () => {
    const { container } = render(<AuthLayout club={CLUB}>contenido</AuthLayout>)

    expect(screen.getAllByAltText('Escudo del club')[0]).toHaveAttribute('src', '/escudo.png')
    expect((container.querySelector('[style]') as HTMLElement).style.backgroundImage).toContain('/login-hero.png')
  })

  it('sin escudo ni imagen de login, muestra el icono de respaldo y el verde sólido', () => {
    const { container } = render(
      <AuthLayout club={{ ...OTRO_CLUB, escudoUrl: null }}>contenido</AuthLayout>
    )

    expect(screen.queryByAltText('Escudo del club')).not.toBeInTheDocument()
    expect(screen.getAllByLabelText('Club sin escudo')).toHaveLength(2)
    expect(container.querySelector('[style]')).toBeNull()
  })
})
