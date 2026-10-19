import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import PartidosLigaExplorer from '@/components/ligas/PartidosLigaExplorer'
import type { PartidoLigaVista } from '@/lib/ligas/resultadosLigaDb'

// Feature #831: ventana del árbitro (lista de partidos de liga) y modal de
// resultado. Las Server Actions y el router se simulan.

const acciones = {
  cambiarEstadoPartidoLiga: vi.fn(),
  guardarMarcadorLiga: vi.fn(),
  finalizarPartidoLiga: vi.fn(),
  noPresentadoLiga: vi.fn(),
}
vi.mock('@/app/arbitro/actions', () => ({
  cambiarEstadoPartidoLiga: (...a: unknown[]) => acciones.cambiarEstadoPartidoLiga(...a),
  guardarMarcadorLiga: (...a: unknown[]) => acciones.guardarMarcadorLiga(...a),
  finalizarPartidoLiga: (...a: unknown[]) => acciones.finalizarPartidoLiga(...a),
  noPresentadoLiga: (...a: unknown[]) => acciones.noPresentadoLiga(...a),
}))
const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }))

const REGLAS = { setsPartido: 3, puntosSet: 25, puntosSetDecisivo: 15, diferenciaMinima: 2 }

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
    reglas: REGLAS,
    ...extra,
  }
}

const PENDIENTE = partido()
const EN_CURSO = partido({ id: 'lp-2', jornadaNumero: 2, localNombre: 'Club Y 1', visitanteNombre: 'Club Z 1', estado: 'en_curso', setsLocal: 1, setsVisitante: 0, sets: [{ local: 25, visitante: 20 }] })
const FINALIZADO = partido({
  id: 'lp-3',
  jornadaNumero: 3,
  localNombre: 'Club P 1',
  visitanteNombre: 'Club Q 1',
  estado: 'finalizado',
  setsLocal: 2,
  setsVisitante: 0,
  sets: [
    { local: 25, visitante: 20 },
    { local: 25, visitante: 22 },
  ],
})

beforeEach(() => {
  vi.clearAllMocks()
  for (const accion of Object.values(acciones)) accion.mockResolvedValue({ ok: true })
})

describe('PartidosLigaExplorer', () => {
  it('entra en «Por jugar»: muestra pendientes y en curso, y oculta los finalizados', () => {
    render(<PartidosLigaExplorer partidos={[PENDIENTE, EN_CURSO, FINALIZADO]} puedeAnular={false} />)
    expect(screen.getByText('ADULTOS 1')).toBeInTheDocument()
    expect(screen.getByText('Club Y 1')).toBeInTheDocument()
    expect(screen.queryByText('Club P 1')).not.toBeInTheDocument()
  })

  it('sin partidos de liga muestra el estado vacío', () => {
    render(<PartidosLigaExplorer partidos={[]} puedeAnular={false} />)
    expect(screen.getByText('Sin partidos de liga')).toBeInTheDocument()
  })

  it('un árbitro sin partidos asignados lo ve explicado (feature #875)', () => {
    render(<PartidosLigaExplorer partidos={[]} puedeAnular={false} soloAsignados />)
    expect(screen.getByText('Sin partidos asignados')).toBeInTheDocument()
    expect(screen.getByText(/Cuando el organizador te asigne/)).toBeInTheDocument()
  })

  it('con filtros que lo ocultan todo ofrece quitarlos', () => {
    render(<PartidosLigaExplorer partidos={[FINALIZADO]} puedeAnular={false} />)
    expect(screen.getByText('Sin partidos')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }))
    expect(screen.getByText('Club P 1')).toBeInTheDocument()
  })

  it('la lista muestra el escudo de cada club o un icono sin él', () => {
    render(<PartidosLigaExplorer partidos={[partido({ localEscudoUrl: 'https://x/escudo-local.png' })]} puedeAnular={false} />)

    expect(screen.getByAltText('Escudo de ADULTOS 1')).toHaveAttribute('src', 'https://x/escudo-local.png')
    expect(screen.getByLabelText('Club X 1 sin escudo')).toBeInTheDocument()
  })

  // El detalle muestra el escudo de cada club (o un icono sin él), el pabellón y la cancha.
  it('el detalle muestra los escudos, el pabellón y la cancha', () => {
    render(<PartidosLigaExplorer partidos={[partido({ localEscudoUrl: 'https://x/escudo-local.png' })]} puedeAnular={false} />)
    fireEvent.click(screen.getByText('ADULTOS 1'))

    const detalle = within(screen.getByRole('dialog'))
    expect(detalle.getByAltText('Escudo de ADULTOS 1')).toHaveAttribute('src', 'https://x/escudo-local.png')
    expect(detalle.getByLabelText('Club X 1 sin escudo')).toBeInTheDocument()
    expect(screen.getByText('Pabellón: Pabellón Municipal')).toBeInTheDocument()
    expect(screen.getByText('Cancha: Pista A')).toBeInTheDocument()
  })

  it('empezar un partido pendiente llama a la acción y refresca', async () => {
    render(<PartidosLigaExplorer partidos={[PENDIENTE]} puedeAnular={false} />)
    fireEvent.click(screen.getByText('ADULTOS 1'))
    fireEvent.click(screen.getByRole('button', { name: 'Empezar partido' }))
    await waitFor(() => expect(acciones.cambiarEstadoPartidoLiga).toHaveBeenCalledWith('lp-1', 'en_curso'))
    await waitFor(() => expect(refresh).toHaveBeenCalled())
  })

  it('el árbitro no ve «No presentado»; el organizador sí', () => {
    const { unmount } = render(<PartidosLigaExplorer partidos={[PENDIENTE]} puedeAnular={false} />)
    fireEvent.click(screen.getByText('ADULTOS 1'))
    expect(screen.queryByRole('button', { name: 'No presentado' })).not.toBeInTheDocument()
    unmount()

    render(<PartidosLigaExplorer partidos={[PENDIENTE]} puedeAnular />)
    fireEvent.click(screen.getByText('ADULTOS 1'))
    expect(screen.getByRole('button', { name: 'No presentado' })).toBeInTheDocument()
  })

  it('en curso: anota los sets y finaliza con ellos', async () => {
    render(<PartidosLigaExplorer partidos={[EN_CURSO]} puedeAnular={false} />)
    fireEvent.click(screen.getByText('Club Y 1'))
    fireEvent.click(screen.getByRole('button', { name: 'Añadir set' }))
    fireEvent.change(screen.getByLabelText('Set 2, puntos de Club Y 1'), { target: { value: '25' } })
    fireEvent.change(screen.getByLabelText('Set 2, puntos de Club Z 1'), { target: { value: '22' } })
    fireEvent.click(screen.getByRole('button', { name: 'Finalizar partido' }))
    await waitFor(() =>
      expect(acciones.finalizarPartidoLiga).toHaveBeenCalledWith('lp-2', [
        { local: 25, visitante: 20 },
        { local: 25, visitante: 22 },
      ])
    )
  })

  it('un set a medias no se envía y avisa', async () => {
    render(<PartidosLigaExplorer partidos={[EN_CURSO]} puedeAnular={false} />)
    fireEvent.click(screen.getByText('Club Y 1'))
    fireEvent.click(screen.getByRole('button', { name: 'Añadir set' }))
    fireEvent.change(screen.getByLabelText('Set 2, puntos de Club Y 1'), { target: { value: '25' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar marcador' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Set 2')
    expect(acciones.guardarMarcadorLiga).not.toHaveBeenCalled()
  })

  it('un error del servidor se muestra y no refresca', async () => {
    acciones.finalizarPartidoLiga.mockResolvedValue({ ok: false, error: 'Set 1: hace falta una diferencia de 2 puntos.' })
    render(<PartidosLigaExplorer partidos={[EN_CURSO]} puedeAnular={false} />)
    fireEvent.click(screen.getByText('Club Y 1'))
    fireEvent.click(screen.getByRole('button', { name: 'Finalizar partido' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('diferencia')
    expect(refresh).not.toHaveBeenCalled()
  })

  it('un finalizado se ve solo de lectura y se corrige volviendo a en curso', async () => {
    render(<PartidosLigaExplorer partidos={[FINALIZADO]} puedeAnular={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }))
    fireEvent.click(screen.getByText('Club P 1'))
    expect(screen.getByLabelText('Set 1, puntos de Club P 1')).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Finalizar partido' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Corregir resultado' }))
    await waitFor(() => expect(acciones.cambiarEstadoPartidoLiga).toHaveBeenCalledWith('lp-3', 'en_curso'))
  })

  it('el organizador resuelve un no presentado: anular o 0-2 al ausente', async () => {
    render(<PartidosLigaExplorer partidos={[PENDIENTE]} puedeAnular />)
    fireEvent.click(screen.getByText('ADULTOS 1'))
    fireEvent.click(screen.getByRole('button', { name: 'No presentado' }))
    fireEvent.click(screen.getByLabelText('Club X 1'))
    fireEvent.click(screen.getByLabelText(/Dar el partido 0-2 al ausente/))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(acciones.noPresentadoLiga).toHaveBeenCalledWith('lp-1', 'visitante', 'derrota'))
  })
})
