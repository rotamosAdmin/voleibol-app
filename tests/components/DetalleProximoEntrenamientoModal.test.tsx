import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import DetalleProximoEntrenamientoModal from '@/components/deportista/DetalleProximoEntrenamientoModal'
import type { ProximoEntrenamientoDeportista } from '@/lib/deportista/obtenerProximoEntrenamientoDeportista'

const ENTRENAMIENTO: ProximoEntrenamientoDeportista = {
  fecha: '2026-10-07',
  horaInicio: '18:00',
  horaFin: '19:30',
  equipoId: 'eq1',
  equipoNombre: 'Infantil Verde',
  pabellonId: null,
  pabellonNombre: null,
  pabellonDireccion: null,
  canchaNombre: null,
  esPuntual: false,
  eventoId: 'ev1',
  horarioPlanificadoId: null,
  respuestaActual: null,
}

function simularFetch() {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function guardarConfirmado() {
  fireEvent.click(screen.getByRole('button', { name: /Sí asistiré/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
  await waitFor(() => expect(screen.getByText('Respuesta guardada.')).toBeTruthy())
}

describe('DetalleProximoEntrenamientoModal', () => {
  afterEach(() => vi.unstubAllGlobals())

  // Feature #580: el tutor responde por un hijo desde la vista Familia.
  it('con deportistaId, lo envía para responder por esa persona', async () => {
    const fetchMock = simularFetch()
    render(<DetalleProximoEntrenamientoModal entrenamiento={ENTRENAMIENTO} onCerrar={() => {}} deportistaId="hijo-1" />)

    await guardarConfirmado()

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      eventoId: 'ev1',
      estado: 'confirmado',
      motivo: '',
      deportistaId: 'hijo-1',
    })
  })

  it('sin deportistaId, responde el propio usuario como hasta ahora', async () => {
    const fetchMock = simularFetch()
    render(<DetalleProximoEntrenamientoModal entrenamiento={ENTRENAMIENTO} onCerrar={() => {}} />)

    await guardarConfirmado()

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).not.toHaveProperty('deportistaId')
  })
})
