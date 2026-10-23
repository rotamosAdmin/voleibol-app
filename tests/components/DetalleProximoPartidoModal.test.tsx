import { describe, it, expect, vi, afterEach } from 'vitest'
import { hayConfirmacion, mensajeDeConfirmacion, responderConfirmacion } from '../setup/confirmacion'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import DetalleProximoPartidoModal from '@/components/deportista/DetalleProximoPartidoModal'
import type { ProximoPartidoDeportista } from '@/lib/deportista/obtenerProximoPartidoDeportista'

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

const PARTIDO: ProximoPartidoDeportista = {
  id: 'p1',
  eventoId: 'evento-p1',
  rival: 'Leganés',
  esLocal: true,
  fechaHora: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString(),
  duracionMinutos: 90,
  estado: 'confirmado',
  equipoNombre: 'Cadete Negro',
  tipoLiga: 'federado',
  categoria: 'cadete',
  competicionGrupo: null,
  tipoCompeticion: null,
  jornada: null,
  lugar: null,
  direccion: null,
  pabellonNombre: 'Príncipe de Asturias',
  pabellonDireccion: null,
  canchaNombre: null,
  origen: 'manual',
  clubIdExterno: null,
  rivalClubIdExterno: null,
  proveedorCode: null,
  respuestaActual: null,
  convocatoria: null,
}

function pulsarFuera() {
  fireEvent.click(screen.getByRole('dialog').parentElement!)
}

// Bugfix #686: "Guardar" dejaba el modal abierto y cerrar no avisaba de una
// respuesta sin guardar.
describe('DetalleProximoPartidoModal', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    routerRefresh.mockReset()
  })

  it('al guardar con éxito refresca la página y cierra el modal', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) })
    vi.stubGlobal('fetch', fetchMock)
    const onCerrar = vi.fn()
    render(<DetalleProximoPartidoModal partido={PARTIDO} onCerrar={onCerrar} />)

    fireEvent.click(screen.getByRole('button', { name: /No puedo ir/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(onCerrar).toHaveBeenCalled())
    expect(routerRefresh).toHaveBeenCalled()
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ eventoId: 'evento-p1', estado: 'rechazado' })
  })

  it('si el guardado falla, muestra el error y no cierra', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({ error: 'Fuera de plazo.' }) }))
    const onCerrar = vi.fn()
    render(<DetalleProximoPartidoModal partido={PARTIDO} onCerrar={onCerrar} />)

    fireEvent.click(screen.getByRole('button', { name: /Sí asistiré/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(screen.getByText('Fuera de plazo.')).toBeTruthy())
    expect(onCerrar).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('sin cambios, cierra sin preguntar', () => {
    const onCerrar = vi.fn()
    render(
      <DetalleProximoPartidoModal
        partido={{ ...PARTIDO, respuestaActual: { estado: 'confirmado', motivo: null } }}
        onCerrar={onCerrar}
      />,
    )

    pulsarFuera()

    expect(hayConfirmacion()).toBe(false)
    expect(onCerrar).toHaveBeenCalled()
  })

  it('con una respuesta distinta de la guardada, avisa; si se cancela, sigue abierto', async () => {
    const onCerrar = vi.fn()
    render(
      <DetalleProximoPartidoModal
        partido={{ ...PARTIDO, respuestaActual: { estado: 'confirmado', motivo: null } }}
        onCerrar={onCerrar}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: /No puedo ir/ }))
    pulsarFuera()

    expect(await mensajeDeConfirmacion()).toBe('No has guardado tu respuesta. ¿Quieres salir sin guardar?')
    await responderConfirmacion(false)
    expect(onCerrar).not.toHaveBeenCalled()
  })

  it('si se acepta el aviso, cierra sin guardar', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const onCerrar = vi.fn()
    render(<DetalleProximoPartidoModal partido={PARTIDO} estadoInicial="rechazado" onCerrar={onCerrar} />)

    fireEvent.keyDown(document, { key: 'Escape' })
    await responderConfirmacion(true)

    expect(onCerrar).toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('la "X" de la esquina (feature #741) cierra con el mismo aviso de respuesta sin guardar', async () => {
    const onCerrar = vi.fn()
    render(<DetalleProximoPartidoModal partido={PARTIDO} estadoInicial="rechazado" onCerrar={onCerrar} />)

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))

    await mensajeDeConfirmacion()
    await responderConfirmacion(false)
    expect(onCerrar).not.toHaveBeenCalled()
  })

  it('con sinAsistencia (vista Entrenador/Admin) nunca pregunta al cerrar', () => {
    const onCerrar = vi.fn()
    render(<DetalleProximoPartidoModal partido={PARTIDO} estadoInicial="rechazado" onCerrar={onCerrar} sinAsistencia />)

    pulsarFuera()

    expect(hayConfirmacion()).toBe(false)
    expect(onCerrar).toHaveBeenCalled()
  })
})
