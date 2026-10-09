import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import DetalleProximoEntrenamientoModal from '@/components/deportista/DetalleProximoEntrenamientoModal'
import type { ProximoEntrenamientoDeportista } from '@/lib/deportista/obtenerProximoEntrenamientoDeportista'

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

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

async function guardarConfirmado(onCerrar: () => void) {
  fireEvent.click(screen.getByRole('button', { name: /Sí asistiré/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
  await waitFor(() => expect(onCerrar).toHaveBeenCalled())
}

function pulsarFuera() {
  fireEvent.click(screen.getByRole('dialog').parentElement!)
}

describe('DetalleProximoEntrenamientoModal', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    routerRefresh.mockReset()
  })

  // Feature #580: el tutor responde por un hijo desde la vista Familia.
  it('con deportistaId, lo envía para responder por esa persona', async () => {
    const fetchMock = simularFetch()
    const onCerrar = vi.fn()
    render(<DetalleProximoEntrenamientoModal entrenamiento={ENTRENAMIENTO} onCerrar={onCerrar} deportistaId="hijo-1" />)

    await guardarConfirmado(onCerrar)

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      eventoId: 'ev1',
      estado: 'confirmado',
      motivo: '',
      deportistaId: 'hijo-1',
    })
  })

  it('sin deportistaId, responde el propio usuario como hasta ahora', async () => {
    const fetchMock = simularFetch()
    const onCerrar = vi.fn()
    render(<DetalleProximoEntrenamientoModal entrenamiento={ENTRENAMIENTO} onCerrar={onCerrar} />)

    await guardarConfirmado(onCerrar)

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).not.toHaveProperty('deportistaId')
  })

  // Bugfix #686: "Guardar" dejaba el modal abierto y la tarjeta sin refrescar.
  it('al guardar con éxito refresca la página y cierra el modal', async () => {
    simularFetch()
    const onCerrar = vi.fn()
    render(<DetalleProximoEntrenamientoModal entrenamiento={ENTRENAMIENTO} onCerrar={onCerrar} />)

    await guardarConfirmado(onCerrar)

    expect(routerRefresh).toHaveBeenCalled()
  })

  it('si el guardado falla, muestra el error y no cierra', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({ error: 'Fuera de plazo.' }) }))
    const onCerrar = vi.fn()
    render(<DetalleProximoEntrenamientoModal entrenamiento={ENTRENAMIENTO} onCerrar={onCerrar} />)

    fireEvent.click(screen.getByRole('button', { name: /Sí asistiré/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(screen.getByText('Fuera de plazo.')).toBeTruthy())
    expect(onCerrar).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  describe('cerrar con cambios sin guardar (bugfix #686)', () => {
    it('sin cambios, cierra sin preguntar', () => {
      vi.stubGlobal('confirm', vi.fn(() => true))
      const onCerrar = vi.fn()
      render(<DetalleProximoEntrenamientoModal entrenamiento={ENTRENAMIENTO} onCerrar={onCerrar} />)

      pulsarFuera()

      expect(confirm).not.toHaveBeenCalled()
      expect(onCerrar).toHaveBeenCalled()
    })

    it('con una respuesta elegida y sin guardar, avisa; si se cancela, sigue abierto', () => {
      vi.stubGlobal('confirm', vi.fn(() => false))
      const onCerrar = vi.fn()
      render(<DetalleProximoEntrenamientoModal entrenamiento={ENTRENAMIENTO} onCerrar={onCerrar} />)

      fireEvent.click(screen.getByRole('button', { name: /Sí asistiré/ }))
      pulsarFuera()

      expect(confirm).toHaveBeenCalledWith('No has guardado tu respuesta. ¿Quieres salir sin guardar?')
      expect(onCerrar).not.toHaveBeenCalled()
    })

    it('si se acepta el aviso (también con Escape), cierra sin guardar', () => {
      vi.stubGlobal('confirm', vi.fn(() => true))
      const fetchMock = simularFetch()
      const onCerrar = vi.fn()
      render(<DetalleProximoEntrenamientoModal entrenamiento={ENTRENAMIENTO} onCerrar={onCerrar} />)

      fireEvent.click(screen.getByRole('button', { name: /No puedo ir/ }))
      fireEvent.keyDown(document, { key: 'Escape' })

      expect(confirm).toHaveBeenCalled()
      expect(onCerrar).toHaveBeenCalled()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('cambiar solo el motivo de una respuesta guardada también avisa', () => {
      vi.stubGlobal('confirm', vi.fn(() => false))
      const onCerrar = vi.fn()
      render(
        <DetalleProximoEntrenamientoModal
          entrenamiento={{ ...ENTRENAMIENTO, respuestaActual: { estado: 'rechazado', motivo: 'Lesión' } }}
          onCerrar={onCerrar}
        />,
      )

      pulsarFuera()
      expect(confirm).not.toHaveBeenCalled()
      expect(onCerrar).toHaveBeenCalledTimes(1)

      fireEvent.change(screen.getByLabelText('Motivo (opcional)'), { target: { value: 'Examen' } })
      pulsarFuera()
      expect(confirm).toHaveBeenCalled()
      expect(onCerrar).toHaveBeenCalledTimes(1)
    })

    it('la respuesta precargada por el botón rápido de la tarjeta cuenta como cambio sin guardar', () => {
      vi.stubGlobal('confirm', vi.fn(() => false))
      const onCerrar = vi.fn()
      render(<DetalleProximoEntrenamientoModal entrenamiento={ENTRENAMIENTO} estadoInicial="rechazado" onCerrar={onCerrar} />)

      pulsarFuera()

      expect(confirm).toHaveBeenCalled()
      expect(onCerrar).not.toHaveBeenCalled()
    })
  })
})
