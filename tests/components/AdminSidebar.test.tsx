import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Home, Users, Swords, Settings } from 'lucide-react'
import AdminSidebar from '@/components/ui/AdminSidebar'

// Cubre la issue #321: sidebar de Administración con estado activo (mismo
// useHrefActivo que TopTabs/BottomNav — ver tests/components/BottomNav.test.tsx)
// y regla contractual de docs/DESIGN.md §6 (activo = verde suave, nunca
// sidebar oscuro).

let pathname = '/admin'

vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
}))

const ITEMS = [
  { href: '/admin', label: 'Resumen', icon: <Home size={20} /> },
  { href: '/admin/personas', label: 'Personas', icon: <Users size={20} /> },
]

describe('AdminSidebar', () => {
  it('pinta cada enlace con su icono, apuntando a su ruta', () => {
    pathname = '/admin'
    render(<AdminSidebar items={ITEMS} />)

    expect(screen.getByRole('link', { name: /Resumen/ })).toHaveAttribute('href', '/admin')
    expect(screen.getByRole('link', { name: /Personas/ })).toHaveAttribute('href', '/admin/personas')
  })

  it('marca "Personas" como activo dentro de su propia sección, no "Resumen"', () => {
    pathname = '/admin/personas/entrenadores/abc-123'
    render(<AdminSidebar items={ITEMS} />)

    expect(screen.getByRole('link', { name: /Personas/ })).toHaveClass('bg-club/10', 'text-club')
    expect(screen.getByRole('link', { name: /Resumen/ })).not.toHaveClass('bg-club/10')
  })

  // Issue #565: Entrenador reutiliza el mismo sidebar, con su raíz
  // (/entrenador) como prefijo de todas sus rutas — igual que /admin.
  it('en Entrenador (issue #565), marca "Partidos" en el detalle de un partido, no "Inicio"', () => {
    pathname = '/entrenador/partido/abc-123'
    render(
      <AdminSidebar
        items={[
          { href: '/entrenador', label: 'Inicio', icon: <Home size={20} /> },
          { href: '/entrenador/partido', label: 'Partidos', icon: <Swords size={20} /> },
        ]}
      />,
    )

    expect(screen.getByRole('link', { name: /Partidos/ })).toHaveClass('bg-club/10', 'text-club')
    expect(screen.getByRole('link', { name: /Inicio/ })).not.toHaveClass('bg-club/10')
  })

  // Feature #670 (mockup Identidad_Desktop.png): bloque "Administración"
  // con Ajustes al pie, separado del resto y con el mismo estado activo.
  it('pinta la sección con su rótulo y marca su enlace activo', () => {
    pathname = '/admin/ajustes/general'
    render(
      <AdminSidebar
        items={ITEMS}
        seccion={{ titulo: 'Administración', items: [{ href: '/admin/ajustes', label: 'Ajustes', icon: <Settings size={20} /> }] }}
      />,
    )

    expect(screen.getByText('Administración')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Ajustes/ })).toHaveClass('bg-club/10', 'text-club')
    expect(screen.getByRole('link', { name: /Resumen/ })).not.toHaveClass('bg-club/10')
  })

  it('sin items en la sección, no pinta su rótulo', () => {
    pathname = '/admin'
    render(<AdminSidebar items={ITEMS} seccion={{ titulo: 'Administración', items: [] }} />)

    expect(screen.queryByText('Administración')).not.toBeInTheDocument()
  })
})
