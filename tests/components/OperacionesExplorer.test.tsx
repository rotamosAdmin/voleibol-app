import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import OperacionesExplorer, { type OperacionRow } from '@/app/admin/operaciones/OperacionesExplorer'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))

// Sin relación con lo que se prueba aquí (issue #336: el enlace "Criterios
// de alerta") — se mockean para no arrastrar sus Server Actions.
vi.mock('@/app/admin/operaciones/ModalOperacion', () => ({ default: () => <p>modal-operacion</p> }))
vi.mock('@/app/admin/operaciones/ModalNuevaTarea', () => ({ default: () => <p>modal-nueva-tarea</p> }))

const OPERACION_ALERTA: OperacionRow = {
  id: 'op-1',
  tipo: 'alerta',
  estado: 'abierta',
  prioridad: null,
  areaResponsable: 'Dirección Técnica',
  responsableId: null,
  responsableNombre: null,
  creadorNombre: null,
  fechaHora: '2026-09-23T09:00:00+02:00',
  descripcion: 'Entrenamiento insuficiente esta semana: 0 de 1 sesiones',
  contexto: 'Infantil A',
  resueltaEn: null,
  resueltaPorNombre: null,
  incidenciaSubtipo: null,
  fotoUrl: null,
  fotoError: null,
}

describe('OperacionesExplorer — "Criterios de alerta" (issue #336)', () => {
  it('no muestra el enlace fuera de la pestaña Alerta', () => {
    render(<OperacionesExplorer operacionesIniciales={[OPERACION_ALERTA]} responsablesDisponibles={[]} error={null} />)

    expect(screen.queryByRole('button', { name: /Criterios de alerta/i })).not.toBeInTheDocument()
  })

  it('en la pestaña Alerta, abre y cierra el modal con los criterios', async () => {
    const usuario = userEvent.setup()
    render(<OperacionesExplorer operacionesIniciales={[OPERACION_ALERTA]} responsablesDisponibles={[]} error={null} />)

    await usuario.click(screen.getByRole('button', { name: 'Alerta' }))

    const enlace = screen.getByRole('button', { name: /Criterios de alerta/i })
    expect(enlace).toBeInTheDocument()

    await usuario.click(enlace)
    expect(screen.getByRole('dialog', { name: 'Criterios de alerta' })).toBeInTheDocument()
    expect(screen.getByText(/no ha abierto la app ese día/i)).toBeInTheDocument()

    await usuario.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('OperacionesExplorer — pestaña inicial desde la URL (issue #381)', () => {
  it('con tipoInicial válido, abre ya filtrado por ese tipo', () => {
    render(<OperacionesExplorer operacionesIniciales={[OPERACION_ALERTA]} responsablesDisponibles={[]} error={null} tipoInicial="alerta" />)

    expect(screen.getByRole('button', { name: 'Alerta' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('con tipoInicial desconocido, cae a "Todas" sin romper', () => {
    render(<OperacionesExplorer operacionesIniciales={[OPERACION_ALERTA]} responsablesDisponibles={[]} error={null} tipoInicial="cancelacion" />)

    expect(screen.getByRole('button', { name: 'Todas' })).toHaveAttribute('aria-pressed', 'true')
  })
})
