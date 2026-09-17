import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Home, Users } from 'lucide-react'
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
})
