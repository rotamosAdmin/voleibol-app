import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import EnlaceResultadosJornada from '@/components/partidos/EnlaceResultadosJornada'
import ProveedorAnalisisRival from '@/components/partidos/ProveedorAnalisisRival'
import ResultadosRival from '@/components/partidos/ResultadosRival'
import type { ResultadoRival, ResultadosJornada, PartidoCompeticion } from '@/lib/partidos/resultadosCompeticion'

// Feature #868: «Resultados de la jornada» (modal) y «Detalle de resultados del rival» (desplegable).

const equipo = (nombre: string) => ({ nombre, clubIdExterno: null })

function partido(extra: Partial<PartidoCompeticion> & Pick<PartidoCompeticion, 'id' | 'local' | 'visitante'>): PartidoCompeticion {
  return {
    competicionId: 'c1',
    partidoId: null,
    jornada: '5',
    fechaHora: '2026-10-03T10:00:00.000Z',
    fechaPorConfirmar: false,
    estado: 'finalizado',
    setsLocal: 3,
    setsVisitante: 0,
    detalleSets: null,
    ...extra,
  }
}

const JORNADA: ResultadosJornada = {
  jornada: '5',
  proveedorCode: null,
  partidos: [
    partido({
      id: 'a',
      local: equipo('CV Leganés'),
      visitante: equipo('CUV Alcorcón'),
      setsLocal: 3,
      setsVisitante: 1,
      detalleSets: [
        { local: 25, visitante: 15 },
        { local: 20, visitante: 25 },
        { local: 25, visitante: 23 },
        { local: 25, visitante: 10 },
      ],
    }),
    partido({ id: 'b', local: equipo('CV Getafe'), visitante: equipo('CV Pinto'), estado: 'confirmado', setsLocal: null, setsVisitante: null }),
    partido({ id: 'c', local: equipo('CV Parla'), visitante: equipo('CV Móstoles'), estado: 'aplazado', setsLocal: null, setsVisitante: null }),
  ],
}

function renderizarEnlace(
  cargarJornada?: (id: string) => Promise<ResultadosJornada | null>,
  props: { competicionId?: string | null; jornada?: string | null } = {}
) {
  const enlace = (
    <EnlaceResultadosJornada
      partidoId="p1"
      competicionId={props.competicionId === undefined ? 'c1' : props.competicionId}
      jornada={props.jornada === undefined ? '5' : props.jornada}
    />
  )
  return render(
    cargarJornada ? (
      <ProveedorAnalisisRival cargar={vi.fn()} cargarJornada={cargarJornada}>
        {enlace}
      </ProveedorAnalisisRival>
    ) : (
      enlace
    )
  )
}

describe('EnlaceResultadosJornada + ResultadosJornadaModal', () => {
  it('sin proveedor, sin competición o sin jornada no se pinta', () => {
    const { unmount } = renderizarEnlace()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    unmount()
    const { unmount: unmount2 } = renderizarEnlace(vi.fn(), { competicionId: null })
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    unmount2()
    renderizarEnlace(vi.fn(), { jornada: null })
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('al pulsarlo carga y muestra los demás partidos: marcador, parciales y «vs» sin resultado si no se han jugado', async () => {
    const cargar = vi.fn().mockResolvedValue(JORNADA)
    renderizarEnlace(cargar)
    fireEvent.click(screen.getByRole('button', { name: 'Resultados de la jornada' }))

    const modal = screen.getByRole('dialog', { name: 'Resultados de la jornada' })
    expect(cargar).toHaveBeenCalledWith('p1')
    expect(await within(modal).findByText('CV Leganés')).toBeInTheDocument()
    expect(within(modal).getByText('3 - 1')).toBeInTheDocument()
    expect(within(modal).getByText('25-15 / 20-25 / 25-23 / 25-10')).toBeInTheDocument()
    expect(within(modal).getByText('CV Getafe')).toBeInTheDocument()
    // Los dos no jugados salen con «vs», sin marcador.
    expect(within(modal).getAllByText('vs')).toHaveLength(2)
    expect(within(modal).getByText('Aplazado')).toBeInTheDocument()
    expect(within(modal).getByRole('heading', { name: 'Jornada 5' })).toBeInTheDocument()
  })

  it('el encuentro contra DESCANSA sale como «<equipo> · Descansa», sin «vs»', async () => {
    const descanso = partido({ id: 'd', local: equipo('CV Fuenlabrada'), visitante: equipo('DESCANSA'), estado: 'confirmado', setsLocal: null, setsVisitante: null })
    renderizarEnlace(vi.fn().mockResolvedValue({ ...JORNADA, partidos: [descanso] }))
    fireEvent.click(screen.getByRole('button', { name: 'Resultados de la jornada' }))
    const modal = screen.getByRole('dialog', { name: 'Resultados de la jornada' })
    expect(await within(modal).findByText('CV Fuenlabrada')).toBeInTheDocument()
    expect(within(modal).getByText('· Descansa')).toBeInTheDocument()
    expect(within(modal).queryByText('DESCANSA')).not.toBeInTheDocument()
    expect(within(modal).queryByText('vs')).not.toBeInTheDocument()
  })

  it('sin más partidos en la jornada, estado vacío', async () => {
    renderizarEnlace(vi.fn().mockResolvedValue({ ...JORNADA, partidos: [] }))
    fireEvent.click(screen.getByRole('button', { name: 'Resultados de la jornada' }))
    expect(await screen.findByText('Sin más partidos')).toBeInTheDocument()
  })

  it('si no se pueden cargar, lo dice', async () => {
    renderizarEnlace(vi.fn().mockResolvedValue(null))
    fireEvent.click(screen.getByRole('button', { name: 'Resultados de la jornada' }))
    await waitFor(() => expect(screen.getByText('No se han podido cargar los resultados de la jornada.')).toBeInTheDocument())
  })
})

describe('ResultadosRival', () => {
  const RESULTADOS: ResultadoRival[] = [
    {
      partidoId: 'x1',
      jornada: '1',
      fechaHora: '2026-10-03T10:00:00.000Z',
      esLocal: true,
      contrario: equipo('Equipo X'),
      setsRival: 3,
      setsContrario: 0,
      detalleSets: [
        { favor: 25, contra: 15 },
        { favor: 25, contra: 14 },
        { favor: 25, contra: 23 },
      ],
    },
    {
      partidoId: 'x3',
      jornada: '3',
      fechaHora: '2026-10-17T10:00:00.000Z',
      esLocal: false,
      contrario: equipo('Equipo Z'),
      setsRival: 2,
      setsContrario: 3,
      detalleSets: null,
    },
  ]

  it('sin partidos no se pinta nada', () => {
    const { container } = render(<ResultadosRival resultados={[]} proveedorCode={null} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('va plegado con el recuento y, al abrirlo, lista cada partido con su frase y parciales', () => {
    render(<ResultadosRival resultados={RESULTADOS} proveedorCode={null} />)
    const cabecera = screen.getByRole('button', { name: 'Detalle de resultados del rival (2)' })
    expect(cabecera).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Equipo X', { exact: false })).not.toBeInTheDocument()

    fireEvent.click(cabecera)
    expect(cabecera).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('J01')).toBeInTheDocument()
    expect(screen.getByText('Vence 3-0')).toBeInTheDocument()
    expect(screen.getByText(/a Equipo X/)).toBeInTheDocument()
    expect(screen.getByText('25-15 / 25-14 / 25-23')).toBeInTheDocument()
    expect(screen.getByText('J03')).toBeInTheDocument()
    expect(screen.getByText('Pierde 2-3')).toBeInTheDocument()
    expect(screen.getByText(/ante Equipo Z/)).toBeInTheDocument()

    fireEvent.click(cabecera)
    expect(screen.queryByText('J01')).not.toBeInTheDocument()
  })
})
