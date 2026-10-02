import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import PageHeader from '@/components/ui/PageHeader'

describe('PageHeader', () => {
  it('muestra la línea divisoria inferior por defecto', () => {
    const { container } = render(<PageHeader titulo="Cuadrante" subtitulo="Semana a semana" />)
    expect(screen.getByRole('heading', { name: 'Cuadrante' })).toBeInTheDocument()
    expect(container.firstElementChild).toHaveClass('border-b', 'border-line', 'pb-4')
  })

  it('omite la línea divisoria con sinSeparador (issue #563, dashboard del Entrenador)', () => {
    const { container } = render(<PageHeader titulo="Hoy" subtitulo="Tus entrenamientos y partidos de hoy" sinSeparador />)
    expect(screen.getByRole('heading', { name: 'Hoy' })).toBeInTheDocument()
    expect(container.firstElementChild).not.toHaveClass('border-b')
    expect(container.firstElementChild).not.toHaveClass('pb-4')
  })

  it('por defecto el título es Oswald en mayúsculas a 32px', () => {
    render(<PageHeader titulo="Cuadrante" />)
    expect(screen.getByRole('heading', { name: 'Cuadrante' })).toHaveClass('font-display', 'uppercase', 'text-[32px]')
  })

  it('con tipografiaTitulo="texto" y tamanoTitulo="h3" el título es Inter sin mayúsculas a 24px (issue #563)', () => {
    render(<PageHeader titulo="Hoy" tamanoTitulo="h3" tipografiaTitulo="texto" />)
    const titulo = screen.getByRole('heading', { name: 'Hoy' })
    expect(titulo).toHaveClass('font-body', 'text-[24px]')
    expect(titulo).not.toHaveClass('uppercase')
    expect(titulo).not.toHaveClass('font-display')
  })
})
