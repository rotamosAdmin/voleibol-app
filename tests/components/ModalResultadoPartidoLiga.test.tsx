import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import ModalResultadoPartidoLiga from '@/components/ligas/ModalResultadoPartidoLiga'
import type { PartidoLigaVista } from '@/lib/ligas/partidosLigaVista'

// Feature #876: flujo guiado del partido del árbitro (detalle → set en curso →
// resumen) del mockup docs/mockups/league/Referee_Match_Detail_Mobile.png. Las
// Server Actions y el router se simulan.

const acciones = {
  cambiarEstadoPartidoLiga: vi.fn(),
  guardarMarcadorLiga: vi.fn(),
  finalizarSetLiga: vi.fn(),
  finalizarPartidoLiga: vi.fn(),
  noPresentadoLiga: vi.fn(),
  obtenerActaLiga: vi.fn(),
  marcarTiempoMuertoLiga: vi.fn(),
  quitarTiempoMuertoLiga: vi.fn(),
}
vi.mock('@/app/arbitro/actions', () => ({
  marcarTiempoMuertoLiga: (...a: unknown[]) => acciones.marcarTiempoMuertoLiga(...a),
  quitarTiempoMuertoLiga: (...a: unknown[]) => acciones.quitarTiempoMuertoLiga(...a),
  cambiarEstadoPartidoLiga: (...a: unknown[]) => acciones.cambiarEstadoPartidoLiga(...a),
  guardarMarcadorLiga: (...a: unknown[]) => acciones.guardarMarcadorLiga(...a),
  finalizarSetLiga: (...a: unknown[]) => acciones.finalizarSetLiga(...a),
  finalizarPartidoLiga: (...a: unknown[]) => acciones.finalizarPartidoLiga(...a),
  noPresentadoLiga: (...a: unknown[]) => acciones.noPresentadoLiga(...a),
  obtenerActaLiga: (...a: unknown[]) => acciones.obtenerActaLiga(...a),
}))
const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }))

const REGLAS = { setsPartido: 3, puntosSet: 25, puntosSetDecisivo: 15, diferenciaMinima: 2, tiemposMuertosSet: 2 }

function partido(extra: Partial<PartidoLigaVista> = {}): PartidoLigaVista {
  return {
    id: 'lp-1',
    ligaId: 'l-1',
    ligaNombre: 'Liga Adultos',
    temporadaNombre: '2033-34',
    jornadaNumero: 1,
    fechaHora: '2033-11-05T09:00:00.000Z',
    pabellonNombre: 'Pabellón Municipal',
    canchaNombre: 'Pista A',
    localId: 'p-1',
    visitanteId: 'p-2',
    localNombre: 'ADULTOS 1',
    visitanteNombre: 'Club X 1',
    localEscudoUrl: null,
    visitanteEscudoUrl: null,
    estado: 'pendiente',
    setsLocal: null,
    setsVisitante: null,
    sets: [],
    ausenteId: null,
    inicioEn: null,
    finEn: null,
    reglas: REGLAS,
    tiemposMuertos: [],
    ...extra,
  }
}

const PENDIENTE = partido()
// Primer set ganado y segundo abierto a 0-0; empezó a las 10:12 (hora de Madrid).
const EN_CURSO = partido({
  id: 'lp-2',
  localNombre: 'Club Y 1',
  visitanteNombre: 'Club Z 1',
  estado: 'en_curso',
  setsLocal: 1,
  setsVisitante: 0,
  sets: [
    { local: 25, visitante: 20 },
    { local: 0, visitante: 0 },
  ],
  inicioEn: '2033-11-05T09:12:00.000Z',
})
const FINALIZADO = partido({
  id: 'lp-3',
  localNombre: 'Club P 1',
  visitanteNombre: 'Club Q 1',
  estado: 'finalizado',
  setsLocal: 2,
  setsVisitante: 0,
  sets: [
    { local: 25, visitante: 20 },
    { local: 25, visitante: 22 },
  ],
  inicioEn: '2033-11-05T09:00:00.000Z',
  finEn: '2033-11-05T10:20:00.000Z',
})

function montar(p: PartidoLigaVista, puedeAnular = false) {
  return render(<ModalResultadoPartidoLiga partido={p} puedeAnular={puedeAnular} onCerrar={vi.fn()} />)
}
const dialogo = () => within(screen.getAllByRole('dialog').at(-1)!)

/** Anota 25-22 en el set en juego escribiendo los puntos. */
function escribir25a22() {
  fireEvent.change(dialogo().getByLabelText('Puntos de Club Y 1'), { target: { value: '25' } })
  fireEvent.change(dialogo().getByLabelText('Puntos de Club Z 1'), { target: { value: '22' } })
}

beforeEach(() => {
  vi.clearAllMocks()
  for (const accion of Object.values(acciones)) accion.mockResolvedValue({ ok: true })
})

describe('detalle del partido pendiente', () => {
  it('muestra los escudos, el marcador a cero y la tabla de sets', () => {
    montar(partido({ localEscudoUrl: 'https://x/escudo-local.png' }))

    expect(dialogo().getByAltText('Escudo de ADULTOS 1')).toHaveAttribute('src', 'https://x/escudo-local.png')
    expect(dialogo().getByLabelText('Club X 1 sin escudo')).toBeInTheDocument()
    expect(dialogo().getAllByText('0 Sets')).toHaveLength(2)
    expect(dialogo().getByRole('table', { name: 'Puntos de cada set' })).toBeInTheDocument()
    expect(dialogo().getByRole('columnheader', { name: 'Set 3' })).toBeInTheDocument()
    expect(dialogo().queryByRole('columnheader', { name: 'Set 4' })).not.toBeInTheDocument()
  })

  it('«Ver detalles» muestra la fecha, el pabellón y la cancha', () => {
    montar(PENDIENTE)
    expect(screen.queryByText('Pabellón Municipal')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Ver detalles' }))
    expect(screen.getByText('Pabellón Municipal')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ocultar detalles' })).toBeInTheDocument()
  })

  it('«Iniciar partido» llama a la acción y refresca', async () => {
    montar(PENDIENTE)
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar partido' }))
    await waitFor(() => expect(acciones.cambiarEstadoPartidoLiga).toHaveBeenCalledWith('lp-1', 'en_curso'))
  })

  it('un error al iniciar se muestra y no refresca', async () => {
    acciones.cambiarEstadoPartidoLiga.mockResolvedValue({ ok: false, error: 'Tu sesión ha caducado.' })
    montar(PENDIENTE)
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar partido' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('sesión')
    expect(refresh).not.toHaveBeenCalled()
  })

  it('sin empezar no hay acta', () => {
    montar(PENDIENTE)
    expect(screen.queryByRole('button', { name: 'Ver acta' })).not.toBeInTheDocument()
  })

  it('el árbitro no ve «No presentado»; el organizador sí', () => {
    const { unmount } = montar(PENDIENTE)
    expect(screen.queryByRole('button', { name: 'No presentado' })).not.toBeInTheDocument()
    unmount()

    montar(PENDIENTE, true)
    expect(screen.getByRole('button', { name: 'No presentado' })).toBeInTheDocument()
  })

  it('el organizador resuelve un no presentado: anular o 0-2 al ausente', async () => {
    montar(PENDIENTE, true)
    fireEvent.click(screen.getByRole('button', { name: 'No presentado' }))
    fireEvent.click(screen.getByLabelText('Club X 1'))
    fireEvent.click(screen.getByLabelText(/Dar el partido 0-2 al ausente/))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(acciones.noPresentadoLiga).toHaveBeenCalledWith('lp-1', 'visitante', 'derrota'))
  })
})

describe('set en curso', () => {
  it('abre en el set en juego con «En juego», la hora de inicio y el selector de sets', () => {
    montar(EN_CURSO)

    expect(dialogo().getByText('En juego')).toBeInTheDocument()
    expect(dialogo().getByText('Inicio: 10:12')).toBeInTheDocument()
    expect(dialogo().getByRole('button', { name: 'Set 2' })).toHaveAttribute('aria-pressed', 'true')
    expect(dialogo().getByRole('button', { name: 'Set 1' })).toBeEnabled()
    expect(dialogo().getByRole('button', { name: 'Set 3' })).toBeDisabled()
    expect(dialogo().getByText('1 set')).toBeInTheDocument()
  })

  it('los puntos se ven y se editan directamente, sin cambiar de modo', () => {
    montar(EN_CURSO)
    expect(dialogo().queryByRole('button', { name: /Escribir los puntos|Anotar punto a punto/ })).not.toBeInTheDocument()
    expect(dialogo().getByLabelText('Puntos de Club Y 1')).toHaveValue('0')
    expect(dialogo().getByLabelText('Puntos de Club Z 1')).toHaveValue('0')
    expect(dialogo().getByText('1 set')).toBeInTheDocument()
    expect(dialogo().getByText('0 sets')).toBeInTheDocument()
  })

  it('punto a punto: cada toque se guarda por separado, en orden y sin refrescar', async () => {
    montar(EN_CURSO)

    fireEvent.click(dialogo().getByRole('button', { name: 'Sumar un punto a Club Y 1' }))
    fireEvent.click(dialogo().getByRole('button', { name: 'Sumar un punto a Club Y 1' }))
    fireEvent.click(dialogo().getByRole('button', { name: 'Sumar un punto a Club Z 1' }))
    await waitFor(() => expect(acciones.guardarMarcadorLiga).toHaveBeenCalledTimes(3))
    const set = (local: number, visitante: number) => [{ local: 25, visitante: 20 }, { local, visitante }]
    expect(acciones.guardarMarcadorLiga).toHaveBeenNthCalledWith(1, 'lp-2', set(1, 0), 'paso', false)
    expect(acciones.guardarMarcadorLiga).toHaveBeenNthCalledWith(2, 'lp-2', set(2, 0), 'paso', false)
    expect(acciones.guardarMarcadorLiga).toHaveBeenNthCalledWith(3, 'lp-2', set(2, 1), 'paso', false)
    expect(refresh).not.toHaveBeenCalled()
    expect(dialogo().getByLabelText('Puntos de Club Y 1')).toHaveValue('2')

    fireEvent.click(dialogo().getByRole('button', { name: 'Quitar un punto a Club Y 1' }))
    await waitFor(() => expect(acciones.guardarMarcadorLiga).toHaveBeenLastCalledWith('lp-2', set(1, 1), 'paso', false))
  })

  it('no baja de cero', () => {
    montar(EN_CURSO)
    expect(dialogo().getByRole('button', { name: 'Quitar un punto a Club Y 1' })).toBeDisabled()
  })

  it('escribiendo los puntos a mano se guardan como «manual»', async () => {
    montar(EN_CURSO)
    escribir25a22()

    await waitFor(() =>
      expect(acciones.guardarMarcadorLiga).toHaveBeenLastCalledWith(
        'lp-2',
        [
          { local: 25, visitante: 20 },
          { local: 25, visitante: 22 },
        ],
        'manual',
        false
      )
    )
    expect(acciones.guardarMarcadorLiga.mock.calls.every((llamada) => llamada[2] === 'manual')).toBe(true)
  })

  it('un error al guardar el marcador se muestra', async () => {
    acciones.guardarMarcadorLiga.mockResolvedValue({ ok: false, error: 'Set 2: indica los puntos de los dos equipos.' })
    montar(EN_CURSO)
    fireEvent.click(dialogo().getByRole('button', { name: 'Sumar un punto a Club Y 1' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Set 2')
  })

  it('cambiar de set muestra los puntos de ese set y «Finalizar set» solo actúa sobre el set en juego', () => {
    montar(EN_CURSO)
    fireEvent.click(dialogo().getByRole('button', { name: 'Set 1' }))

    expect(dialogo().getByLabelText('Puntos de Club Y 1')).toHaveValue('25')
    expect(dialogo().getByRole('button', { name: 'Finalizar set' })).toBeDisabled()
  })

  it('«Finalizar set» envía los sets y abre el siguiente sin ofrecer terminar el partido', async () => {
    acciones.finalizarSetLiga.mockResolvedValue({ ok: true, decidido: false })
    montar(EN_CURSO)
    fireEvent.change(dialogo().getByLabelText('Puntos de Club Y 1'), { target: { value: '20' } })
    fireEvent.change(dialogo().getByLabelText('Puntos de Club Z 1'), { target: { value: '25' } })
    fireEvent.click(dialogo().getByRole('button', { name: 'Finalizar set' }))

    await waitFor(() =>
      expect(acciones.finalizarSetLiga).toHaveBeenCalledWith('lp-2', [
        { local: 25, visitante: 20 },
        { local: 20, visitante: 25 },
      ], false)
    )
    expect(await screen.findByRole('button', { name: 'Set 3' })).toBeEnabled()
    expect(dialogo().queryByRole('button', { name: 'Terminar partido' })).not.toBeInTheDocument()
  })

  it('un error del servidor al finalizar el set se muestra y no refresca', async () => {
    acciones.finalizarSetLiga.mockResolvedValue({ ok: false, error: 'Set 2: se gana al llegar a 25 puntos.' })
    montar(EN_CURSO)
    fireEvent.click(dialogo().getByRole('button', { name: 'Finalizar set' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Set 2')
    expect(refresh).not.toHaveBeenCalled()
  })

  it('«Finalizar partido» sin ganador avisa y no pasa al resumen', async () => {
    montar(EN_CURSO)
    fireEvent.click(dialogo().getByRole('button', { name: 'Finalizar partido' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByText('¿Finalizar partido?')).not.toBeInTheDocument()
    expect(acciones.finalizarPartidoLiga).not.toHaveBeenCalled()
  })

  it('con ganador ofrece «Terminar partido», abre el resumen y confirma', async () => {
    acciones.finalizarSetLiga.mockResolvedValue({ ok: true, decidido: true })
    montar(EN_CURSO)
    escribir25a22()
    fireEvent.click(dialogo().getByRole('button', { name: 'Finalizar set' }))

    fireEvent.click(await screen.findByRole('button', { name: 'Terminar partido' }))
    expect(screen.queryByRole('button', { name: 'Finalizar set' })).not.toBeInTheDocument()
    expect(dialogo().getByText('¿Finalizar partido?')).toBeInTheDocument()
    expect(dialogo().getByText('Inicio del partido')).toBeInTheDocument()
    expect(dialogo().getByText('10:12')).toBeInTheDocument()
    expect(dialogo().getByText('Fin del partido')).toBeInTheDocument()
    expect(dialogo().getAllByText('Sets')).toHaveLength(2)

    fireEvent.click(dialogo().getByRole('button', { name: 'Confirmar' }))
    await waitFor(() =>
      expect(acciones.finalizarPartidoLiga).toHaveBeenCalledWith('lp-2', [
        { local: 25, visitante: 20 },
        { local: 25, visitante: 22 },
      ], false)
    )
  })

  describe('puntos irregulares', () => {
    it('escribir un marcador imposible (27-0 en un set a 25) pide aceptar el aviso; «Cancelar» lo deja como estaba', () => {
      montar(EN_CURSO)
      fireEvent.change(dialogo().getByLabelText('Puntos de Club Y 1'), { target: { value: '27' } })

      expect(dialogo().getByText('Puntos irregulares')).toBeInTheDocument()
      expect(dialogo().getByText(/son irregulares, y se reflejará así en el acta/)).toBeInTheDocument()
      expect(acciones.guardarMarcadorLiga).not.toHaveBeenCalled()

      fireEvent.click(dialogo().getByRole('button', { name: 'Cancelar' }))
      expect(screen.queryByText('Puntos irregulares')).not.toBeInTheDocument()
      expect(acciones.guardarMarcadorLiga).not.toHaveBeenCalled()
      expect(dialogo().getByLabelText('Puntos de Club Y 1')).toHaveValue('0')
    })

    it('al continuar se anotan con el aviso aceptado, y en ese set no se vuelve a preguntar', async () => {
      montar(EN_CURSO)
      fireEvent.change(dialogo().getByLabelText('Puntos de Club Y 1'), { target: { value: '27' } })
      fireEvent.click(dialogo().getByRole('button', { name: 'Continuar y anotarlos' }))

      await waitFor(() => expect(acciones.guardarMarcadorLiga).toHaveBeenCalledWith('lp-2', [{ local: 25, visitante: 20 }, { local: 27, visitante: 0 }], 'manual', true))
      expect(dialogo().getByLabelText('Puntos de Club Y 1')).toHaveValue('27')

      fireEvent.click(dialogo().getByRole('button', { name: 'Sumar un punto a Club Y 1' }))
      expect(screen.queryByText('Puntos irregulares')).not.toBeInTheDocument()
      await waitFor(() => expect(acciones.guardarMarcadorLiga).toHaveBeenLastCalledWith('lp-2', [{ local: 25, visitante: 20 }, { local: 28, visitante: 0 }], 'paso', true))
    })

    it('sumar un punto con el + a un set ya terminado (25-20) es irregular', () => {
      montar(EN_CURSO)
      fireEvent.click(dialogo().getByRole('button', { name: 'Set 1' }))
      fireEvent.click(dialogo().getByRole('button', { name: 'Sumar un punto a Club Z 1' }))

      expect(dialogo().getByText('Puntos irregulares')).toBeInTheDocument()
      expect(dialogo().getByText(/ya estaba terminado con 25-20/)).toBeInTheDocument()
      expect(acciones.guardarMarcadorLiga).not.toHaveBeenCalled()
    })

    it('un marcador posible (25-24 o 26-24) no avisa', async () => {
      montar(EN_CURSO)
      fireEvent.change(dialogo().getByLabelText('Puntos de Club Y 1'), { target: { value: '25' } })
      fireEvent.change(dialogo().getByLabelText('Puntos de Club Z 1'), { target: { value: '24' } })
      fireEvent.click(dialogo().getByRole('button', { name: 'Sumar un punto a Club Y 1' }))
      expect(screen.queryByText('Puntos irregulares')).not.toBeInTheDocument()
      await waitFor(() => expect(acciones.guardarMarcadorLiga).toHaveBeenCalledTimes(3))
    })

    it('«Finalizar set» con un set sin terminar (22-20) pide aceptar el aviso antes de enviarlo', async () => {
      acciones.finalizarSetLiga.mockResolvedValue({ ok: true, decidido: false })
      montar(EN_CURSO)
      fireEvent.change(dialogo().getByLabelText('Puntos de Club Y 1'), { target: { value: '22' } })
      fireEvent.change(dialogo().getByLabelText('Puntos de Club Z 1'), { target: { value: '20' } })
      fireEvent.click(dialogo().getByRole('button', { name: 'Finalizar set' }))

      expect(dialogo().getByText('Puntos irregulares')).toBeInTheDocument()
      expect(dialogo().getByText(/Set 2: se gana al llegar a 25 puntos/)).toBeInTheDocument()
      expect(acciones.finalizarSetLiga).not.toHaveBeenCalled()

      fireEvent.click(dialogo().getByRole('button', { name: 'Continuar y anotarlos' }))
      await waitFor(() => expect(acciones.finalizarSetLiga).toHaveBeenCalledWith('lp-2', [{ local: 25, visitante: 20 }, { local: 22, visitante: 20 }], true))
    })

    it('«Finalizar partido» con un set irregular pide aceptar el aviso antes del resumen', () => {
      montar(partido({ ...EN_CURSO, sets: [{ local: 25, visitante: 20 }, { local: 22, visitante: 20 }] }))
      fireEvent.click(dialogo().getByRole('button', { name: 'Finalizar partido' }))

      expect(dialogo().getByText('Puntos irregulares')).toBeInTheDocument()
      fireEvent.click(dialogo().getByRole('button', { name: 'Continuar y anotarlos' }))
      expect(dialogo().getByText('¿Finalizar partido?')).toBeInTheDocument()
    })
  })

  it('«Cancelar» en el resumen vuelve al set sin finalizar', async () => {
    acciones.finalizarSetLiga.mockResolvedValue({ ok: true, decidido: true })
    montar(EN_CURSO)
    escribir25a22()
    fireEvent.click(dialogo().getByRole('button', { name: 'Finalizar set' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Terminar partido' }))

    fireEvent.click(dialogo().getByRole('button', { name: 'Cancelar' }))
    expect(dialogo().getByRole('button', { name: 'Terminar partido' })).toBeInTheDocument()
    expect(acciones.finalizarPartidoLiga).not.toHaveBeenCalled()
  })

  it('un error del servidor al confirmar se muestra en el resumen', async () => {
    acciones.finalizarSetLiga.mockResolvedValue({ ok: true, decidido: true })
    acciones.finalizarPartidoLiga.mockResolvedValue({ ok: false, error: 'Tu sesión ha caducado.' })
    montar(EN_CURSO)
    escribir25a22()
    fireEvent.click(dialogo().getByRole('button', { name: 'Finalizar set' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Terminar partido' }))
    refresh.mockClear()
    fireEvent.click(dialogo().getByRole('button', { name: 'Confirmar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('sesión')
    expect(refresh).not.toHaveBeenCalled()
  })

  it('el organizador puede marcar un no presentado en pleno partido; el árbitro no', () => {
    const { unmount } = montar(EN_CURSO, true)
    expect(dialogo().getByRole('button', { name: 'No presentado' })).toBeInTheDocument()
    unmount()
    montar(EN_CURSO)
    expect(screen.queryByRole('button', { name: 'No presentado' })).not.toBeInTheDocument()
  })

  it('al cerrar con puntos sin refrescar, refresca para que la lista los vea', () => {
    const onCerrar = vi.fn()
    render(<ModalResultadoPartidoLiga partido={EN_CURSO} puedeAnular={false} onCerrar={onCerrar} />)
    fireEvent.click(dialogo().getByRole('button', { name: 'Sumar un punto a Club Y 1' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onCerrar).toHaveBeenCalled()
    expect(refresh).toHaveBeenCalledTimes(1)
  })
})

describe('cambio de lado (feature #1019)', () => {
  beforeEach(() => window.localStorage.clear())

  /** Nombres de los campos de puntos en el orden en que se ven (izquierda, derecha). */
  const ordenDePuntos = () => dialogo().getAllByLabelText(/^Puntos de /).map((campo) => campo.getAttribute('aria-label'))

  it('⇄ pasa al visitante a la izquierda y lo deshace', () => {
    montar(EN_CURSO)
    const boton = dialogo().getByRole('button', { name: 'Cambiar los equipos de lado' })
    expect(boton).toHaveAttribute('aria-pressed', 'false')
    expect(ordenDePuntos()).toEqual(['Puntos de Club Y 1', 'Puntos de Club Z 1'])

    fireEvent.click(boton)
    expect(boton).toHaveAttribute('aria-pressed', 'true')
    expect(ordenDePuntos()).toEqual(['Puntos de Club Z 1', 'Puntos de Club Y 1'])

    fireEvent.click(boton)
    expect(ordenDePuntos()).toEqual(['Puntos de Club Y 1', 'Puntos de Club Z 1'])
  })

  it('solo es interfaz: el + del equipo de la izquierda suma a ese equipo y se guarda desde el local', async () => {
    montar(EN_CURSO)
    fireEvent.click(dialogo().getByRole('button', { name: 'Cambiar los equipos de lado' }))
    const sumar = dialogo().getAllByRole('button', { name: /^Sumar un punto a / })
    expect(sumar[0]).toHaveAccessibleName('Sumar un punto a Club Z 1')

    fireEvent.click(sumar[0])
    await waitFor(() =>
      expect(acciones.guardarMarcadorLiga).toHaveBeenCalledWith('lp-2', [{ local: 25, visitante: 20 }, { local: 0, visitante: 1 }], 'paso', false)
    )
    expect(acciones.cambiarEstadoPartidoLiga).not.toHaveBeenCalled()
  })

  it('se recuerda por partido en este navegador al cerrar y volver a abrir', () => {
    const { unmount } = montar(EN_CURSO)
    fireEvent.click(dialogo().getByRole('button', { name: 'Cambiar los equipos de lado' }))
    unmount()

    montar(EN_CURSO)
    expect(ordenDePuntos()).toEqual(['Puntos de Club Z 1', 'Puntos de Club Y 1'])
    unmount()

    montar({ ...EN_CURSO, id: 'lp-otro' })
    expect(ordenDePuntos()).toEqual(['Puntos de Club Y 1', 'Puntos de Club Z 1'])
  })

  it('sin almacenamiento disponible, el cambio se aplica igual mientras está abierto', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    montar(EN_CURSO)
    fireEvent.click(dialogo().getByRole('button', { name: 'Cambiar los equipos de lado' }))
    expect(ordenDePuntos()).toEqual(['Puntos de Club Z 1', 'Puntos de Club Y 1'])
    getItem.mockRestore()
    setItem.mockRestore()
  })
})

describe('tiempos muertos (feature #1019)', () => {
  const marcar = (equipo: string) => dialogo().getByRole('button', { name: new RegExp(`^T\\. muerto \\d/2 · ${equipo}$`) })

  it('cada equipo ve sus tiempos muertos del set elegido y los pide hasta el máximo', async () => {
    acciones.marcarTiempoMuertoLiga.mockResolvedValue({ ok: true, tiemposMuertos: [{ set: 2, equipo: 'local' }, { set: 2, equipo: 'local' }] })
    montar({ ...EN_CURSO, tiemposMuertos: [{ set: 2, equipo: 'local' }] })
    expect(marcar('Club Y 1')).toHaveTextContent('T. muerto 1/2')
    expect(marcar('Club Z 1')).toHaveTextContent('T. muerto 0/2')
    expect(dialogo().getByRole('button', { name: 'Quitar un tiempo muerto a Club Z 1' })).toBeDisabled()

    fireEvent.click(marcar('Club Y 1'))
    await waitFor(() => expect(marcar('Club Y 1')).toHaveTextContent('T. muerto 2/2'))
    expect(acciones.marcarTiempoMuertoLiga).toHaveBeenCalledWith('lp-2', 2, 'local')
    expect(marcar('Club Y 1')).toBeDisabled()

    // En el set 1 no se pidió ninguno.
    fireEvent.click(dialogo().getByRole('button', { name: 'Set 1' }))
    expect(marcar('Club Y 1')).toHaveTextContent('T. muerto 0/2')
  })

  it('− quita el último del equipo en ese set', async () => {
    acciones.quitarTiempoMuertoLiga.mockResolvedValue({ ok: true, tiemposMuertos: [] })
    montar({ ...EN_CURSO, tiemposMuertos: [{ set: 2, equipo: 'visitante' }] })
    fireEvent.click(dialogo().getByRole('button', { name: 'Quitar un tiempo muerto a Club Z 1' }))
    await waitFor(() => expect(marcar('Club Z 1')).toHaveTextContent('T. muerto 0/2'))
    expect(acciones.quitarTiempoMuertoLiga).toHaveBeenCalledWith('lp-2', 2, 'visitante')
  })

  it('muestra el error del servidor y no cambia el contador', async () => {
    acciones.marcarTiempoMuertoLiga.mockResolvedValue({ ok: false, error: 'Cada equipo puede pedir como mucho 2 tiempos muertos por set.' })
    montar(EN_CURSO)
    fireEvent.click(marcar('Club Y 1'))
    expect(await dialogo().findByRole('alert')).toHaveTextContent('como mucho 2 tiempos muertos')
    expect(marcar('Club Y 1')).toHaveTextContent('T. muerto 0/2')
  })

  it('con el cambio de lado, cada contador va con su equipo', async () => {
    window.localStorage.clear()
    acciones.marcarTiempoMuertoLiga.mockResolvedValue({ ok: true, tiemposMuertos: [{ set: 2, equipo: 'visitante' }] })
    montar(EN_CURSO)
    fireEvent.click(dialogo().getByRole('button', { name: 'Cambiar los equipos de lado' }))
    fireEvent.click(dialogo().getAllByRole('button', { name: /^T\. muerto / })[0])
    await waitFor(() => expect(acciones.marcarTiempoMuertoLiga).toHaveBeenCalledWith('lp-2', 2, 'visitante'))
  })

  it('sin tiempos muertos en la edición, no se ofrecen', () => {
    montar({ ...EN_CURSO, reglas: { ...EN_CURSO.reglas, tiemposMuertosSet: 0 } })
    expect(dialogo().queryByRole('button', { name: /^T\. muerto / })).not.toBeInTheDocument()
  })
})

describe('partido finalizado', () => {
  it('se ve de solo lectura y abrirlo no cambia nada (feature #1019)', () => {
    montar(FINALIZADO)
    expect(dialogo().getByRole('table', { name: 'Puntos de cada set' })).toBeInTheDocument()
    expect(dialogo().queryByRole('button', { name: 'Finalizar set' })).not.toBeInTheDocument()
    expect(dialogo().queryByRole('button', { name: 'Sumar un punto a Club P 1' })).not.toBeInTheDocument()
    expect(Object.values(acciones).every((accion) => accion.mock.calls.length === 0)).toBe(true)
  })

  it('sin permiso de corrección (árbitro, director técnico) no se puede corregir', () => {
    montar(FINALIZADO, true)
    expect(dialogo().queryByRole('button', { name: 'Corregir resultado' })).not.toBeInTheDocument()
  })

  it('el administrador lo corrige solo tras confirmarlo', async () => {
    render(<ModalResultadoPartidoLiga partido={FINALIZADO} puedeAnular puedeCorregir onCerrar={vi.fn()} />)
    fireEvent.click(dialogo().getByRole('button', { name: 'Corregir resultado' }))
    expect(dialogo().getByText('¿Seguro que quieres corregirlo?', { exact: false })).toBeInTheDocument()
    expect(acciones.cambiarEstadoPartidoLiga).not.toHaveBeenCalled()

    fireEvent.click(dialogo().getByRole('button', { name: 'Corregir' }))
    await waitFor(() => expect(acciones.cambiarEstadoPartidoLiga).toHaveBeenCalledWith('lp-3', 'en_curso'))
  })

  it('si el administrador cancela la confirmación, el partido no cambia', async () => {
    render(<ModalResultadoPartidoLiga partido={FINALIZADO} puedeAnular puedeCorregir onCerrar={vi.fn()} />)
    fireEvent.click(dialogo().getByRole('button', { name: 'Corregir resultado' }))
    fireEvent.click(dialogo().getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1))
    expect(acciones.cambiarEstadoPartidoLiga).not.toHaveBeenCalled()
  })

  it('«Ver acta» carga el acta: árbitro, horas, sets y correcciones', async () => {
    acciones.obtenerActaLiga.mockResolvedValue({
      ok: true,
      acta: {
        inicioEn: '2033-11-05T09:00:00.000Z',
        finEn: '2033-11-05T10:20:00.000Z',
        arbitroInicia: 'Ana Árbitra',
        arbitroFinaliza: 'Luis Colegiado',
        sets: [
          {
            local: 25,
            visitante: 20,
            inicioEn: '2033-11-05T09:00:00.000Z',
            finEn: '2033-11-05T09:30:00.000Z',
            puntos: [
              { tipo: 'punto', local: 1, visitante: 0, en: '2033-11-05T09:01:00.000Z' },
              { tipo: 'punto', local: 1, visitante: 1, en: '2033-11-05T09:02:00.000Z' },
              { tipo: 'correccion', local: 1, visitante: 0, en: '2033-11-05T09:03:00.000Z' },
              { tipo: 'manual', local: 24, visitante: 20, en: '2033-11-05T09:20:00.000Z' },
            ],
          },
          { local: 25, visitante: 22, inicioEn: '2033-11-05T09:35:00.000Z', finEn: '2033-11-05T10:20:00.000Z', puntos: [] },
        ],
        correcciones: [{ nombre: 'Ana Árbitra', en: '2033-11-05T11:00:00.000Z' }],
      },
    })
    montar(FINALIZADO)
    fireEvent.click(dialogo().getByRole('button', { name: 'Ver acta' }))

    expect(await screen.findByText('Luis Colegiado')).toBeInTheDocument()
    expect(acciones.obtenerActaLiga).toHaveBeenCalledWith('lp-3')
    const acta = dialogo()
    expect(acta.getByText('Set 2')).toBeInTheDocument()
    expect(acta.getByText(/Resultado corregido por Ana Árbitra/)).toBeInTheDocument()
    // Horas en la zona del club (CET, una más que UTC en noviembre).
    expect(acta.getByText('10:35 – 11:20')).toBeInTheDocument()
  })

  it('el acta muestra los tiempos muertos de cada set con el equipo y la hora; un acta antigua sin ellos se ve igual (feature #1019)', async () => {
    acciones.obtenerActaLiga.mockResolvedValue({
      ok: true,
      acta: {
        inicioEn: '2033-11-05T09:00:00.000Z',
        finEn: '2033-11-05T10:20:00.000Z',
        arbitroInicia: 'Ana Árbitra',
        arbitroFinaliza: null,
        sets: [
          {
            local: 25,
            visitante: 20,
            inicioEn: '2033-11-05T09:00:00.000Z',
            finEn: '2033-11-05T09:30:00.000Z',
            puntos: [],
            irregular: false,
            tiemposMuertos: [
              { equipo: 'visitante', en: '2033-11-05T09:10:00.000Z' },
              { equipo: 'local', en: '2033-11-05T09:20:00.000Z' },
            ],
          },
          { local: 25, visitante: 22, inicioEn: '2033-11-05T09:35:00.000Z', finEn: '2033-11-05T10:20:00.000Z', puntos: [], irregular: false },
        ],
        correcciones: [],
      },
    })
    montar(FINALIZADO)
    fireEvent.click(dialogo().getByRole('button', { name: 'Ver acta' }))

    expect(await screen.findByText(/Tiempos muertos:/)).toHaveTextContent('Tiempos muertos: Club Q 1 (10:10), Club P 1 (10:20)')
    expect(screen.getAllByText(/Tiempos muertos:/)).toHaveLength(1)
  })

  it('el acta muestra cómo se sumaron los puntos de un set anotado uno a uno; sin anotaciones, solo el contaje final', async () => {
    acciones.obtenerActaLiga.mockResolvedValue({
      ok: true,
      acta: {
        inicioEn: '2033-11-05T09:00:00.000Z',
        finEn: '2033-11-05T10:20:00.000Z',
        arbitroInicia: 'Ana Árbitra',
        arbitroFinaliza: null,
        sets: [
          {
            local: 2,
            visitante: 1,
            inicioEn: '2033-11-05T09:00:00.000Z',
            finEn: '2033-11-05T09:30:00.000Z',
            puntos: [
              { tipo: 'punto', local: 1, visitante: 0, en: '2033-11-05T09:01:00.000Z' },
              { tipo: 'punto', local: 1, visitante: 1, en: '2033-11-05T09:02:00.000Z' },
              { tipo: 'punto', local: 2, visitante: 1, en: '2033-11-05T09:03:00.000Z' },
              { tipo: 'correccion', local: 1, visitante: 1, en: '2033-11-05T09:04:00.000Z' },
              { tipo: 'manual', local: 2, visitante: 1, en: '2033-11-05T09:05:00.000Z' },
            ],
          },
          { local: 25, visitante: 22, inicioEn: '2033-11-05T09:35:00.000Z', finEn: '2033-11-05T10:20:00.000Z', puntos: [] },
        ],
        correcciones: [],
      },
    })
    montar(FINALIZADO)
    fireEvent.click(dialogo().getByRole('button', { name: 'Ver acta' }))
    await screen.findByText('Ana Árbitra')

    // Solo el set anotado punto a punto se despliega.
    expect(screen.getByRole('button', { name: 'Evolución del set 1' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: 'Evolución del set 2' })).not.toBeInTheDocument()
    expect(screen.queryByRole('list', { name: /Marcador tras cada anotación/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Evolución del set 1' }))
    expect(screen.getByRole('button', { name: 'Evolución del set 1' })).toHaveAttribute('aria-expanded', 'true')
    const lista = within(screen.getByRole('list', { name: 'Marcador tras cada anotación del set 1' }))
    expect(lista.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['1-0', '1-1', '2-1', '−1-1', '2-1'])
    expect(screen.getByText('5 anotaciones', { exact: false })).toBeInTheDocument()
    expect(screen.getByText(/punto de Club P 1/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Evolución del set 1' }))
    expect(screen.queryByRole('list', { name: /Marcador tras cada anotación/ })).not.toBeInTheDocument()
  })

  it('el acta muestra el error si no se puede leer', async () => {
    acciones.obtenerActaLiga.mockResolvedValue({ ok: false, error: 'Ese partido no está entre los que tienes asignados.' })
    montar(FINALIZADO)
    fireEvent.click(dialogo().getByRole('button', { name: 'Ver acta' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('asignados')
  })
})

describe('partido anulado', () => {
  const anulado = partido({ id: 'lp-4', localNombre: 'Club A 1', visitanteNombre: 'Club B 1', estado: 'no_jugado', ausenteId: 'p-2' })

  it('lo reabre solo el organizador', () => {
    const { unmount } = montar(anulado)
    expect(screen.getByText(/Partido anulado/)).toBeInTheDocument()
    expect(screen.getByText('No se presentó Club B 1')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reabrir partido' })).not.toBeInTheDocument()
    unmount()

    montar(anulado, true)
    expect(screen.getByRole('button', { name: 'Reabrir partido' })).toBeInTheDocument()
  })
})
