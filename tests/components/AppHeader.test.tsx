import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import AppHeader from '@/components/ui/AppHeader'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('@/lib/actions/auth', () => ({ cerrarSesion: vi.fn() }))

const CLUB = { nombre: 'Club Voleibol Collado Villalba', nombreCorto: 'Collado Villalba', escudoUrl: '/escudo.png' }
const OTRO_CLUB = { nombre: 'Club Voleibol Majadahonda', nombreCorto: 'Majadahonda', escudoUrl: '/escudo.png' }

// Cubre la issue #241 (Fase 0 de la #239): el nombre del club llega como
// dato (prop `nombreClub`, resuelto en servidor desde la tabla `clubes`) en
// vez de estar escrito a mano en el componente.

describe('AppHeader', () => {
  // Feature #723: avatar con iniciales, nombre y rol (MenuUsuario) en vez de "Hola, {nombre}".
  it('con usuario, muestra su avatar en lugar del saludo', () => {
    render(<AppHeader club={CLUB} usuario={{ nombre: 'Ana Ortiz', iniciales: 'AO', rol: 'Administrador', hrefCuenta: '/admin/cuenta' }} />)

    expect(screen.getByRole('button', { name: /Ana Ortiz, Administrador/ })).toHaveTextContent('AO')
    expect(screen.queryByText(/Hola,/)).not.toBeInTheDocument()
  })

  it('sin usuario (login, privacidad, 404), no muestra perfil', () => {
    render(<AppHeader club={CLUB} />)
    expect(screen.queryByRole('button', { name: /menú de la cuenta/ })).not.toBeInTheDocument()
  })

  it('pinta el nombre del club recibido como prop, no un texto fijo', () => {
    render(<AppHeader club={CLUB} />)

    expect(screen.getByText('Club Voleibol')).toBeInTheDocument()
    expect(screen.getByText('Collado Villalba')).toBeInTheDocument()
  })

  it('con otro club, refleja el nombre nuevo (no queda "Collado Villalba" hardcodeado)', () => {
    render(<AppHeader club={OTRO_CLUB} />)

    expect(screen.getByText('Club Voleibol')).toBeInTheDocument()
    expect(screen.getByText('Majadahonda')).toBeInTheDocument()
    expect(screen.queryByText('Collado Villalba')).not.toBeInTheDocument()
  })

  // Issue #321: botón hamburguesa que pliega el AdminSidebar — igual que
  // el de notificaciones, solo aparece si el llamador pasa un handler real.
  it('sin onToggleSidebar, no muestra el botón de menú', () => {
    render(<AppHeader club={CLUB} />)

    expect(screen.queryByRole('button', { name: 'Plegar u expandir el menú' })).not.toBeInTheDocument()
  })

  it('con onToggleSidebar, muestra el botón y dispara el handler al pulsarlo', () => {
    const onToggleSidebar = vi.fn()
    render(<AppHeader club={CLUB} onToggleSidebar={onToggleSidebar} />)

    fireEvent.click(screen.getByRole('button', { name: 'Plegar u expandir el menú' }))
    expect(onToggleSidebar).toHaveBeenCalledTimes(1)
  })

  // Feature #672: nombre corto y escudo de Ajustes › Identidad.
  it('pinta el nombre corto en grande y lo que lo precede encima', () => {
    render(<AppHeader club={{ nombre: 'Club Deportivo Voleibol Las Rozas', nombreCorto: 'Las Rozas', escudoUrl: '/escudo.png' }} />)

    expect(screen.getByText('Club Deportivo Voleibol')).toBeInTheDocument()
    expect(screen.getByText('Las Rozas')).toBeInTheDocument()
    expect(screen.getByAltText('Escudo del club')).toHaveAttribute('src', '/escudo.png')
  })

  it('sin escudo, muestra el icono de respaldo en vez de una imagen', () => {
    render(<AppHeader club={{ ...CLUB, escudoUrl: null }} />)

    expect(screen.queryByAltText('Escudo del club')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Club sin escudo')).toBeInTheDocument()
  })
})
