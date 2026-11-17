import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { EscudoEquipo } from '@/components/deportista/ClasificacionCard'
import ProveedorEscudoClub from '@/components/ProveedorEscudoClub'
import { proveedorUsaEscudoDelClub } from '@/lib/competiciones/escudoDelClubPropio'

// Feature #1090: en ADS (Clupik) no hay escudos de organizador y el de nuestro equipo es el del club.

const ESCUDO_CLUB = '/club/escudo.png'

function imagen(contenedor: HTMLElement) {
  return contenedor.querySelector('img')
}

describe('proveedorUsaEscudoDelClub', () => {
  it('solo los organizadores de Clupik (ADS) usan el escudo del club', () => {
    expect(proveedorUsaEscudoDelClub('clupik-ads-sierra')).toBe(true)
    expect(proveedorUsaEscudoDelClub('fmvb')).toBe(false)
    expect(proveedorUsaEscudoDelClub('rfevb')).toBe(false)
    expect(proveedorUsaEscudoDelClub('manual')).toBe(false)
    expect(proveedorUsaEscudoDelClub(null)).toBe(false)
    expect(proveedorUsaEscudoDelClub(undefined)).toBe(false)
  })
})

describe('EscudoEquipo: nuestro equipo en una competición ADS', () => {
  it('lleva el escudo del club', () => {
    const { container } = render(
      <ProveedorEscudoClub url={ESCUDO_CLUB}>
        <EscudoEquipo clubIdExterno={null} proveedorCode="clupik-ads-sierra" propio />
      </ProveedorEscudoClub>
    )
    expect(imagen(container)).toHaveAttribute('src', ESCUDO_CLUB)
  })

  it('el rival conserva el Shield', () => {
    const { container } = render(
      <ProveedorEscudoClub url={ESCUDO_CLUB}>
        <EscudoEquipo clubIdExterno={null} proveedorCode="clupik-ads-sierra" />
      </ProveedorEscudoClub>
    )
    expect(imagen(container)).toBeNull()
  })

  it('un club sin escudo muestra el Shield', () => {
    const { container } = render(
      <ProveedorEscudoClub url={null}>
        <EscudoEquipo clubIdExterno={null} proveedorCode="clupik-ads-sierra" propio />
      </ProveedorEscudoClub>
    )
    expect(imagen(container)).toBeNull()
  })

  it('si la imagen falla, cae al Shield', () => {
    const { container } = render(
      <ProveedorEscudoClub url={ESCUDO_CLUB}>
        <EscudoEquipo clubIdExterno={null} proveedorCode="clupik-ads-sierra" propio />
      </ProveedorEscudoClub>
    )
    fireEvent.error(imagen(container)!)
    expect(imagen(container)).toBeNull()
  })
})

describe('EscudoEquipo: otros proveedores no cambian', () => {
  it('un equipo federado sigue con el escudo de su federación, propio o no', () => {
    const { container } = render(
      <ProveedorEscudoClub url={ESCUDO_CLUB}>
        <EscudoEquipo clubIdExterno="123" proveedorCode="fmvb" propio />
      </ProveedorEscudoClub>
    )
    expect(imagen(container)).toHaveAttribute('src', '/api/escudos/fmvb/123')
  })

  it('un equipo propio de una competición manual no toma el escudo del club', () => {
    const { container } = render(
      <ProveedorEscudoClub url={ESCUDO_CLUB}>
        <EscudoEquipo clubIdExterno={null} proveedorCode="manual" propio />
      </ProveedorEscudoClub>
    )
    expect(imagen(container)).toBeNull()
  })

  it('sin proveedor de contexto (tests sueltos), el Shield', () => {
    render(<EscudoEquipo clubIdExterno={null} proveedorCode="clupik-ads-sierra" propio />)
    expect(screen.queryByRole('img')).toBeNull()
  })
})
