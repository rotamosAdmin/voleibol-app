import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import SelectorArea, { type OpcionArea } from '@/components/ui/SelectorArea'

let pathname = '/entrenador'
vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
}))

const OPCIONES: OpcionArea[] = [
  { id: 'entrenador', etiqueta: 'Entrenador', href: '/entrenador', icono: null },
  { id: 'familia', etiqueta: 'Familia', href: '/familia', icono: null },
]

beforeEach(() => {
  pathname = '/entrenador'
})

describe('SelectorArea (feature #613)', () => {
  it('enlaza cada área y marca la activa', () => {
    render(<SelectorArea opciones={OPCIONES} activa="entrenador" />)

    expect(screen.getByRole('navigation', { name: 'Cambiar de área' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Entrenador' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Familia' })).toHaveAttribute('href', '/familia')
    expect(screen.getByRole('link', { name: 'Familia' })).not.toHaveAttribute('aria-current')
  })

  it('en la pantalla de inicio del área se ve también en móvil', () => {
    render(<SelectorArea opciones={OPCIONES} activa="entrenador" />)

    expect(screen.getByRole('navigation', { name: 'Cambiar de área' })).not.toHaveClass('hidden')
  })

  it('en el resto de pantallas del área se oculta en móvil (solo desktop/tablet)', () => {
    pathname = '/entrenador/cuadrante'
    render(<SelectorArea opciones={OPCIONES} activa="entrenador" />)

    const selector = screen.getByRole('navigation', { name: 'Cambiar de área', hidden: true })
    expect(selector).toHaveClass('hidden')
    expect(selector).toHaveClass('md:block')
  })

  it('con un solo área no se muestra', () => {
    render(<SelectorArea opciones={[OPCIONES[0]]} activa="entrenador" />)

    expect(screen.queryByRole('navigation', { name: 'Cambiar de área' })).not.toBeInTheDocument()
  })
})
