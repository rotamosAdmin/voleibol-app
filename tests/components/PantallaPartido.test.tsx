import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PantallaPartido from '@/app/entrenador/partido/[id]/PantallaPartido'
import { actualizarBalonesEntregados, actualizarDevolucionBalones } from '@/app/entrenador/partido/[id]/actions'
import { crearSolicitud } from '@/lib/operaciones/crearSolicitud'

// Detalle de partido del entrenador (issue #347, Fase 5 del análisis #239):
// ver el partido, balones del club solo si es local (docs/CURRENT_STATE.md
// "Partidos (administración)": quedaron fuera del alta administrativa a
// propósito, para esta pantalla), solicitar aplazamiento (crearSolicitud con
// origen "partido") y reportar incidencia (enlace ya soportado).

vi.mock('@/app/entrenador/partido/[id]/actions', () => ({
  actualizarBalonesEntregados: vi.fn(),
  actualizarDevolucionBalones: vi.fn(),
}))

vi.mock('@/lib/operaciones/crearSolicitud', () => ({
  crearSolicitud: vi.fn(),
}))

function partidoBase(overrides: Record<string, unknown> = {}) {
  return {
    id: 'p1',
    rival: 'Club Rival',
    es_local: true,
    lugar: null,
    jornada: 'Jornada 5',
    competicion: 'Liga autonómica',
    estado: 'confirmado',
    balones_entregados: 3,
    todos_devueltos: true,
    balones_no_devueltos: 0,
    fecha_hora: '2026-11-15T18:00:00+01:00',
    equipo_nombre: 'Alevín A',
    cancha_nombre: 'Pista 1',
    pabellon_nombre: 'Benlliure',
    ...overrides,
  }
}

beforeEach(() => {
  vi.mocked(actualizarBalonesEntregados).mockReset().mockResolvedValue({ ok: true })
  vi.mocked(actualizarDevolucionBalones).mockReset().mockResolvedValue({ ok: true })
  vi.mocked(crearSolicitud).mockReset().mockResolvedValue({ ok: true })
})

describe('PantallaPartido', () => {
  it('muestra el equipo, el rival, la jornada/competición y el estado', () => {
    render(<PantallaPartido partido={partidoBase()} />)

    expect(screen.getByText('Alevín A vs Club Rival')).toBeInTheDocument()
    expect(screen.getByText('Jornada 5 · Liga autonómica')).toBeInTheDocument()
    expect(screen.getByText('Confirmado')).toBeInTheDocument()
  })

  it('partido local: muestra los balones del club y persiste el contador de entregados', async () => {
    const usuario = userEvent.setup()
    render(<PantallaPartido partido={partidoBase()} />)

    expect(screen.getByText('Balones entregados')).toBeInTheDocument()

    await usuario.click(screen.getByLabelText('Sumar balón entregado'))

    expect(screen.getByText('4')).toBeInTheDocument()
    await waitFor(() => expect(actualizarBalonesEntregados).toHaveBeenCalledWith('p1', 4))
  })

  it('desmarcar "todos devueltos" revela el contador de no devueltos y lo persiste', async () => {
    const usuario = userEvent.setup()
    render(<PantallaPartido partido={partidoBase()} />)

    expect(screen.queryByText('Balones no devueltos')).not.toBeInTheDocument()

    await usuario.click(screen.getByLabelText('Todos los balones han sido devueltos'))

    expect(screen.getByText('Balones no devueltos')).toBeInTheDocument()
    await waitFor(() => expect(actualizarDevolucionBalones).toHaveBeenCalledWith('p1', false, 0))
  })

  it('partido de visitante: no muestra la sección de balones', () => {
    render(<PantallaPartido partido={partidoBase({ es_local: false, lugar: 'Pabellón del rival' })} />)

    expect(screen.queryByText('Balones entregados')).not.toBeInTheDocument()
    expect(screen.getByText('Pabellón del rival')).toBeInTheDocument()
  })

  it('desde un estado sin aplazamiento disponible, la acción aparece deshabilitada', () => {
    render(<PantallaPartido partido={partidoBase({ estado: 'aplazado' })} />)

    expect(screen.getByRole('button', { name: /aplazamiento/i })).toBeDisabled()
  })

  it('solicitar aplazamiento: envía el motivo con el id del partido y refleja el nuevo estado', async () => {
    const usuario = userEvent.setup()
    render(<PantallaPartido partido={partidoBase()} />)

    await usuario.click(screen.getByRole('button', { name: /aplazamiento/i }))
    await usuario.type(screen.getByLabelText('Motivo'), 'Lesión de varias deportistas')
    await usuario.click(screen.getByRole('button', { name: /enviar solicitud/i }))

    await waitFor(() => expect(crearSolicitud).toHaveBeenCalledWith('Lesión de varias deportistas', 'p1'))
    expect(await screen.findByText('Solicitud de aplazamiento')).toBeInTheDocument()
  })

  it('si crearSolicitud falla, muestra el error y no cierra el modal', async () => {
    vi.mocked(crearSolicitud).mockResolvedValue({ ok: false, error: 'Este partido ya no admite una solicitud de aplazamiento.' })
    const usuario = userEvent.setup()
    render(<PantallaPartido partido={partidoBase()} />)

    await usuario.click(screen.getByRole('button', { name: /aplazamiento/i }))
    await usuario.type(screen.getByLabelText('Motivo'), 'Motivo cualquiera')
    await usuario.click(screen.getByRole('button', { name: /enviar solicitud/i }))

    expect(await screen.findByText('Este partido ya no admite una solicitud de aplazamiento.')).toBeInTheDocument()
  })

  it('el enlace de incidencia lleva el partidoId', () => {
    render(<PantallaPartido partido={partidoBase()} />)

    expect(screen.getByRole('link', { name: /incidencia/i })).toHaveAttribute(
      'href',
      '/entrenador/incidencia/nueva?partidoId=p1'
    )
  })
})
