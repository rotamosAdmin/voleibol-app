import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import NuevoPartido from '@/components/partidos/NuevoPartido'

// Feature #755: «+ Nuevo partido» del módulo Partidos de Administración.

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))

const ACCIONES = {
  crear: vi.fn(),
  actualizar: vi.fn(),
  cambiarEstado: vi.fn(),
  comprobarConflicto: vi.fn(),
  guardarResultado: vi.fn(),
  quitarResultado: vi.fn(),
}
const EQUIPO = { id: 'equipo-1', nombre: 'Infantil A', entrenadorPrincipalId: null }

describe('NuevoPartido', () => {
  it('sin equipos de la temporada activa (o cerrada), no se ofrece', () => {
    render(<NuevoPartido acciones={ACCIONES} opciones={{ equipos: [], entrenadores: [], pabellones: [] }} />)
    expect(screen.queryByRole('button', { name: '+ Nuevo partido' })).not.toBeInTheDocument()
  })

  it('abre el formulario de alta con los equipos de la temporada activa', () => {
    render(<NuevoPartido acciones={ACCIONES} opciones={{ equipos: [EQUIPO], entrenadores: [], pabellones: [] }} />)
    fireEvent.click(screen.getByRole('button', { name: '+ Nuevo partido' }))

    expect(screen.getByRole('dialog')).toHaveTextContent('Nuevo partido')
    expect(screen.getByLabelText('Equipo')).toHaveValue('equipo-1')
    expect(screen.getByRole('button', { name: 'Crear partido' })).toBeInTheDocument()
  })
})
