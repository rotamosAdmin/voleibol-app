import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import PartidosLigaExplorer from '@/components/ligas/PartidosLigaExplorer'
import type { PartidoLigaVista } from '@/lib/ligas/partidosLigaVista'

// Feature #831: ventana del árbitro (lista de partidos de liga) y modal de
// resultado. Las Server Actions y el router se simulan.

const acciones = {
  cambiarEstadoPartidoLiga: vi.fn(),
  guardarMarcadorLiga: vi.fn(),
  finalizarSetLiga: vi.fn(),
  finalizarPartidoLiga: vi.fn(),
  noPresentadoLiga: vi.fn(),
  obtenerActaLiga: vi.fn(),
}
vi.mock('@/app/arbitro/actions', () => ({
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
const EN_CURSO = partido({
  id: 'lp-2',
  jornadaNumero: 2,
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
  inicioEn: '2033-11-05T09:00:00.000Z',
  finEn: '2033-11-05T10:20:00.000Z',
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
})
