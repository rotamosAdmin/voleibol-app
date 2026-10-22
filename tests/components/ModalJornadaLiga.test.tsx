import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import ModalJornadaLiga from '@/app/admin/ligas/ModalJornadaLiga'
import type { PabellonLiga, ParticipanteLiga } from '@/lib/ligas/edicionLiga'

// Feature #830: alta de una jornada en dos pasos (datos y propuesta editable).
// Las Server Actions se simulan.

const acciones = { proponerJornadaLiga: vi.fn(), confirmarJornadaLiga: vi.fn() }
vi.mock('@/app/admin/ligas/jornadasLigaActions', () => ({
  proponerJornadaLiga: (...a: unknown[]) => acciones.proponerJornadaLiga(...a),
  confirmarJornadaLiga: (...a: unknown[]) => acciones.confirmarJornadaLiga(...a),
}))

const PARTICIPANTES: ParticipanteLiga[] = [
  { id: 'p-1', nombre: 'ADULTOS 1', clubNombre: 'Club Propio', ligaClubId: 1, equipoId: 'eq-1', propio: true },
  { id: 'p-2', nombre: 'Club X 1', clubNombre: 'Club X', ligaClubId: 2, equipoId: null, propio: false },
  { id: 'p-3', nombre: 'Club Y 1', clubNombre: 'Club Y', ligaClubId: 3, equipoId: null, propio: false },
  { id: 'p-4', nombre: 'Club Z 1', clubNombre: 'Club Z', ligaClubId: 4, equipoId: null, propio: false },
]

const PABELLONES: PabellonLiga[] = [
  { id: 'b-1', nombre: 'Pabellón Municipal', direccion: 'Calle Mayor 1', canchas: ['Pista A', 'Pista B'], pabellonId: 'pab-1', delClub: true },
]

const PROPUESTA = {
  ok: true,
  semilla: 5,
  faltan: [],
  partidos: [
    { localId: 'p-1', visitanteId: 'p-2', franja: 0, cancha: 1 },
    { localId: 'p-3', visitanteId: 'p-4', franja: 0, cancha: 2 },
  ],
}

const alConfirmar = vi.fn()
const alCerrar = vi.fn()

function modal(yaCruzados: [string, string][] = []) {
  return render(
    <ModalJornadaLiga
      edicionId="e-1"
      participantes={PARTICIPANTES}
      pabellones={PABELLONES}
      yaCruzados={yaCruzados}
      duracionPorDefecto={60}
      onConfirmada={alConfirmar}
      onCerrar={alCerrar}
    />
  )
}

async function proponer() {
  fireEvent.change(screen.getByLabelText('Fecha *'), { target: { value: '2026-11-07' } })
  fireEvent.click(screen.getByRole('button', { name: 'Proponer enfrentamientos' }))
  await screen.findByRole('button', { name: 'Confirmar jornada' })
}

beforeEach(() => {
  Object.values(acciones).forEach((accion) => accion.mockReset())
  alConfirmar.mockReset()
  alCerrar.mockReset()
})

describe('ModalJornadaLiga', () => {
  it('pide una fecha válida antes de proponer', () => {
    modal()

    fireEvent.click(screen.getByRole('button', { name: 'Proponer enfrentamientos' }))

    expect(screen.getByRole('alert')).toHaveTextContent('fecha válida')
    expect(acciones.proponerJornadaLiga).not.toHaveBeenCalled()
  })

  it('propone con los datos del formulario (duración de la edición por defecto) y muestra los enfrentamientos', async () => {
    acciones.proponerJornadaLiga.mockResolvedValue(PROPUESTA)
    modal()

    await proponer()

    expect(acciones.proponerJornadaLiga).toHaveBeenCalledWith(
      'e-1',
      { ligaPabellonId: 'b-1', equipoIds: ['p-1', 'p-2', 'p-3', 'p-4'], fecha: '2026-11-07', horaInicio: '10:00', duracionMin: 60, partidosPorEquipo: 2 },
      undefined
    )
    expect(screen.getByLabelText('Local del partido 1')).toHaveValue('p-1')
    expect(screen.getByLabelText('Visitante del partido 2')).toHaveValue('p-4')
    expect(screen.getByLabelText('Hora del partido 1')).toHaveDisplayValue('10:00')
  })

  it('indica a quién le faltan partidos', async () => {
    acciones.proponerJornadaLiga.mockResolvedValue({ ...PROPUESTA, faltan: [{ equipoId: 'p-4', faltan: 1 }] })
    modal()

    await proponer()

    expect(screen.getByRole('status')).toHaveTextContent('Club Z 1 (1)')
  })

  it('«Otra propuesta» pide una semilla distinta', async () => {
    acciones.proponerJornadaLiga.mockResolvedValue(PROPUESTA)
    modal()
    await proponer()

    fireEvent.click(screen.getByRole('button', { name: 'Otra propuesta' }))

    await waitFor(() => expect(acciones.proponerJornadaLiga).toHaveBeenCalledTimes(2))
    expect(acciones.proponerJornadaLiga.mock.calls[1][2]).toBe(6)
  })

  it('al editar a mano valida: un equipo en las dos canchas a la vez bloquea la confirmación', async () => {
    acciones.proponerJornadaLiga.mockResolvedValue(PROPUESTA)
    modal()
    await proponer()

    fireEvent.change(screen.getByLabelText('Local del partido 2'), { target: { value: 'p-1' } })

    expect(screen.getByRole('alert')).toHaveTextContent('dos canchas a la vez')
    expect(screen.getByRole('button', { name: 'Confirmar jornada' })).toBeDisabled()
  })

  it('un cruce ya programado en otra jornada bloquea la confirmación', async () => {
    acciones.proponerJornadaLiga.mockResolvedValue(PROPUESTA)
    modal([['p-2', 'p-1']])
    await proponer()

    expect(screen.getByRole('alert')).toHaveTextContent('ya se jugó o está programado')
    expect(screen.getByRole('button', { name: 'Confirmar jornada' })).toBeDisabled()
  })

  it('se puede quitar y añadir un partido', async () => {
    acciones.proponerJornadaLiga.mockResolvedValue(PROPUESTA)
    modal()
    await proponer()

    fireEvent.click(screen.getByRole('button', { name: 'Quitar el partido 2' }))
    expect(screen.queryByLabelText('Local del partido 2')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Añadir partido' }))
    expect(screen.getByLabelText('Local del partido 2')).toBeInTheDocument()
  })

  it('confirma con los partidos editados y avisa a la pantalla', async () => {
    acciones.proponerJornadaLiga.mockResolvedValue(PROPUESTA)
    acciones.confirmarJornadaLiga.mockResolvedValue({ ok: true, avisos: [{ equipo: 'ADULTOS 1', hora: '10:00', con: 'ADULTOS 2', motivo: 'cancha' }] })
    modal()
    await proponer()

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar jornada' }))

    await waitFor(() => expect(alConfirmar).toHaveBeenCalledWith([{ equipo: 'ADULTOS 1', hora: '10:00', con: 'ADULTOS 2', motivo: 'cancha' }]))
    expect(acciones.confirmarJornadaLiga).toHaveBeenCalledWith('e-1', expect.objectContaining({ fecha: '2026-11-07' }), PROPUESTA.partidos)
  })

  it('muestra el error del servidor sin cerrar', async () => {
    acciones.proponerJornadaLiga.mockResolvedValue(PROPUESTA)
    acciones.confirmarJornadaLiga.mockResolvedValue({ ok: false, error: 'Algún cruce ya está programado en otra jornada.' })
    modal()
    await proponer()

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar jornada' }))

    expect(await screen.findByText(/Algún cruce ya está programado/)).toBeInTheDocument()
    expect(alConfirmar).not.toHaveBeenCalled()
  })

  it('«Volver» regresa a los datos sin perderlos', async () => {
    acciones.proponerJornadaLiga.mockResolvedValue(PROPUESTA)
    modal()
    await proponer()

    fireEvent.click(screen.getByRole('button', { name: 'Volver' }))

    expect(screen.getByLabelText('Fecha *')).toHaveValue('2026-11-07')
  })
})
