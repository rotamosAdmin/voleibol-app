import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import PestanasPartidos from '@/components/partidos/PestanasPartidos'

// Feature #704 (mockup public/Mocks/matches/Partidos_Entrenador_Desktop.png):
// pestañas Partidos / Clasificación del módulo, cada una en su ruta.

let pathname = '/entrenador/partido'

vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
}))

describe('PestanasPartidos', () => {
  it('pinta Partidos y Clasificación enlazando a su ruta bajo `base`', () => {
    render(<PestanasPartidos base="/admin/partidos" />)

    const enlaces = screen.getAllByRole('link')
    expect(enlaces.map((enlace) => enlace.textContent)).toEqual(['Partidos', 'Clasificación'])
    expect(enlaces.map((enlace) => enlace.getAttribute('href'))).toEqual(['/admin/partidos', '/admin/partidos/clasificacion'])
  })

  it('en la ruta base, la activa es Partidos', () => {
    pathname = '/entrenador/partido'
    render(<PestanasPartidos base="/entrenador/partido" />)

    expect(screen.getByRole('link', { name: 'Partidos' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Clasificación' })).not.toHaveAttribute('aria-current')
  })

  it('en /clasificacion, la activa es Clasificación', () => {
    pathname = '/entrenador/partido/clasificacion'
    render(<PestanasPartidos base="/entrenador/partido" />)

    expect(screen.getByRole('link', { name: 'Clasificación' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Partidos' })).not.toHaveAttribute('aria-current')
  })
})
