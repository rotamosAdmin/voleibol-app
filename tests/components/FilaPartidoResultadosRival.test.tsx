import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import FilaPartidoModulo from '@/components/partidos/FilaPartidoModulo'
import ProveedorAnalisisRival from '@/components/partidos/ProveedorAnalisisRival'
import type { PartidoAdmin } from '@/lib/partidos/obtenerPartidosAdmin'
import type { AnalisisRival } from '@/lib/partidos/analisisRival'
import type { ResultadosJornada } from '@/lib/partidos/resultadosCompeticion'
import { construirFechaHora, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

// Feature #868: en la fila de resultado, «Resultados jornada» bajo «Acta» y el
// rival como enlace a su análisis, sin entrar en el detalle.

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))

function partido(extra: Partial<PartidoAdmin> = {}): PartidoAdmin {
  return {
    id: 'p1',
    eventoId: 'e1',
    rival: 'Leganés',
    esLocal: true,
    fechaHora: construirFechaHora(zona, '2025-10-08', '18:00'),
    duracionMinutos: 90,
    estado: 'finalizado',
    equipoId: 'eq-cadete',
    equipoNombre: 'Cadete Negro',
    tipoLiga: 'federado',
    categoria: 'cadete',
    competicionGrupo: 'A',
    tipoCompeticion: 'Federadas',
    jornada: '3',
    lugar: null,
    direccion: null,
    pabellonNombre: null,
    pabellonDireccion: null,
    canchaNombre: null,
    origen: 'sincronizado',
    clubIdExterno: null,
    rivalClubIdExterno: null,
    proveedorCode: 'fmvb',
    respuestaActual: null,
    convocatoria: null,
    setsFavor: 3,
    setsContra: 1,
    detalleSets: null,
    competicionEtiqueta: null,
    competicionId: 'c1',
    resultadoSincronizable: false,
    entrenadorId: null,
    entrenadorNombre: null,
    actaUrl: 'https://intranet.fmvoley.com/Public/ResumenPartido.aspx?Id=1',
    ...extra,
  }
}

const ANALISIS: AnalisisRival = {
  rival: 'Leganés',
  rivalClubIdExterno: null,
  proveedorCode: 'fmvb',
  totalEquipos: 12,
  hayJornadas: false,
  cifrasRival: null,
  cifrasPropias: null,
  valoracion: null,
  pocosDatos: false,
  enfrentamientos: [],
  resultadosRival: [],
}

const JORNADA: ResultadosJornada = { jornada: '3', proveedorCode: 'fmvb', partidos: [] }

function renderizar(p: PartidoAdmin, onAbrir = vi.fn()) {
  render(
    <ProveedorAnalisisRival cargar={vi.fn().mockResolvedValue(ANALISIS)} cargarJornada={vi.fn().mockResolvedValue(JORNADA)}>
      <FilaPartidoModulo partido={p} onAbrir={onAbrir} />
    </ProveedorAnalisisRival>
  )
  return onAbrir
}

describe('FilaPartidoModulo · resultados de la jornada y análisis del rival (feature #868)', () => {
  it('«Resultados jornada» va bajo «Acta» y abre la modal sin abrir el detalle', async () => {
    const onAbrir = renderizar(partido())
    const acta = screen.getByRole('link', { name: /acta/i })
    const enlace = screen.getByRole('button', { name: /Resultados jornada/ })
    expect(acta.parentElement).toBe(enlace.parentElement)
    expect(acta.compareDocumentPosition(enlace) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    fireEvent.click(enlace)
    expect(await screen.findByRole('dialog', { name: 'Resultados de la jornada' })).toBeInTheDocument()
    expect(onAbrir).not.toHaveBeenCalled()
  })

  it('sin acta, el enlace de la jornada sigue; sin competición o sin finalizar, no hay enlace', () => {
    const { unmount } = render(
      <ProveedorAnalisisRival cargar={vi.fn()} cargarJornada={vi.fn()}>
        <FilaPartidoModulo partido={partido({ actaUrl: null })} onAbrir={() => {}} />
      </ProveedorAnalisisRival>
    )
    expect(screen.getByRole('button', { name: /Resultados jornada/ })).toBeInTheDocument()
    unmount()
    renderizar(partido({ competicionId: null }))
    expect(screen.queryByRole('button', { name: /Resultados jornada/ })).not.toBeInTheDocument()
  })

  it('el nombre del rival abre su análisis y no el detalle del partido', async () => {
    const onAbrir = renderizar(partido())
    fireEvent.click(screen.getByTitle('Ver análisis del rival'))
    expect(await screen.findByRole('dialog', { name: 'Análisis de Leganés' })).toBeInTheDocument()
    expect(onAbrir).not.toHaveBeenCalled()
  })

  it('sin competición sincronizada, el rival es texto normal y la fila abre el detalle', () => {
    const onAbrir = renderizar(partido({ competicionId: null }))
    expect(screen.queryByTitle('Ver análisis del rival')).not.toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button')[0])
    expect(onAbrir).toHaveBeenCalled()
  })
})

describe('FilaPartidoModulo · equipo que descansa (feature #870)', () => {
  const descansa = (extra: Partial<PartidoAdmin> = {}) =>
    partido({ rival: 'DESCANSA', estado: 'confirmado', setsFavor: null, setsContra: null, actaUrl: null, ...extra })

  it('muestra «Descansa esta jornada» en lugar del enfrentamiento y no se abre como partido', () => {
    const onAbrir = renderizar(descansa())
    expect(screen.getAllByText('Descansa esta jornada').length).toBeGreaterThan(0)
    expect(screen.queryByText('DESCANSA')).not.toBeInTheDocument()
    expect(screen.queryByTitle('Ver análisis del rival')).not.toBeInTheDocument()
    expect(screen.queryByText('Confirmado')).not.toBeInTheDocument()
    fireEvent.click(screen.getAllByText('Cadete Negro')[0])
    expect(onAbrir).not.toHaveBeenCalled()
  })

  it('«Resultados jornada» solo cuando la jornada ha terminado', async () => {
    const { unmount } = render(
      <ProveedorAnalisisRival cargar={vi.fn()} cargarJornada={vi.fn().mockResolvedValue(JORNADA)}>
        <FilaPartidoModulo partido={descansa({ jornadaTerminada: false })} onAbrir={() => {}} />
      </ProveedorAnalisisRival>
    )
    expect(screen.queryByRole('button', { name: /Resultados jornada/ })).not.toBeInTheDocument()
    unmount()
    renderizar(descansa({ jornadaTerminada: true }))
    fireEvent.click(screen.getByRole('button', { name: /Resultados jornada/ }))
    expect(await screen.findByRole('dialog', { name: 'Resultados de la jornada' })).toBeInTheDocument()
  })
})

