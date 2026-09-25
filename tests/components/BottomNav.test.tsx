import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Home, CalendarDays, Zap, TriangleAlert } from 'lucide-react'
import BottomNav from '@/components/ui/BottomNav'

// Cubre la issue #228 (navegación responsive del Entrenador): BottomNav
// sustituye a TopTabs en móvil, con la misma lógica de "href activo" (el
// más específico que encaje), no "el primero que haga match".

let pathname = '/entrenador'

vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
}))

const ITEMS = [
  { href: '/entrenador', label: 'Inicio', icon: <Home size={20} strokeWidth={2.25} /> },
  { href: '/entrenador/cuadrante', label: 'Cuadrante', icon: <CalendarDays size={20} strokeWidth={2.25} /> },
  { href: '/entrenador/puntual', label: 'Entreno extra', icon: <Zap size={20} strokeWidth={2.25} /> },
  { href: '/entrenador/incidencia/nueva', label: 'Incidencias', icon: <TriangleAlert size={20} strokeWidth={2.25} /> },
]

describe('BottomNav', () => {
  it('pinta los cuatro accesos, cada uno enlazando a su ruta', () => {
    pathname = '/entrenador'
    render(<BottomNav items={ITEMS} />)

    expect(screen.getByRole('link', { name: /Inicio/ })).toHaveAttribute('href', '/entrenador')
    expect(screen.getByRole('link', { name: /Cuadrante/ })).toHaveAttribute('href', '/entrenador/cuadrante')
    expect(screen.getByRole('link', { name: /Entreno extra/ })).toHaveAttribute('href', '/entrenador/puntual')
    expect(screen.getByRole('link', { name: /Incidencias/ })).toHaveAttribute('href', '/entrenador/incidencia/nueva')
  })

  it('marca "Inicio" como activo en una ruta hija (sesión) que no coincide con ningún otro acceso', () => {
    pathname = '/entrenador/sesion/abc-123'
    render(<BottomNav items={ITEMS} />)

    expect(screen.getByRole('link', { name: /Inicio/ })).toHaveClass('text-club')
    expect(screen.getByRole('link', { name: /Cuadrante/ })).toHaveClass('text-text-secondary')
  })

  it('marca "Cuadrante" como activo dentro de su propia sección, no "Inicio"', () => {
    pathname = '/entrenador/cuadrante'
    render(<BottomNav items={ITEMS} />)

    expect(screen.getByRole('link', { name: /Cuadrante/ })).toHaveClass('text-club')
    expect(screen.getByRole('link', { name: /Inicio/ })).toHaveClass('text-text-secondary')
  })

  // Issue #305: deportista/tutor con doble rol usa BottomNav con solo 2 accesos.
  it('usa grid-cols-2 (no grid-cols-4) cuando recibe solo dos items', () => {
    pathname = '/deportista'
    const dosItems = [
      { href: '/deportista', label: 'Mis equipos', icon: <Home size={20} /> },
      { href: '/familia', label: 'Familia', icon: <Home size={20} /> },
    ]
    render(<BottomNav items={dosItems} />)

    expect(screen.getByRole('link', { name: /Mis equipos/ })).toHaveAttribute('href', '/deportista')
    expect(screen.getByRole('navigation')).toHaveClass('grid-cols-2')
    expect(screen.getByRole('navigation')).not.toHaveClass('grid-cols-4')
  })
})
