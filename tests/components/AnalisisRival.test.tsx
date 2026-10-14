import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import EquipoDetallePartido from '@/components/partidos/EquipoDetallePartido'
import ProveedorAnalisisRival from '@/components/partidos/ProveedorAnalisisRival'
import type { AnalisisRival, CifrasEquipo } from '@/lib/partidos/analisisRival'

// Feature #799: el rival del detalle de un partido abre su análisis.

function cifras(extra: Partial<CifrasEquipo>): CifrasEquipo {
  return {
    nombre: '',
    posicion: null,
    puntos: null,
    jugados: null,
    ganados: null,
    perdidos: null,
    porcentajeVictorias: null,
    ganados3: null,
    ganados2: null,
    perdidos1: null,
    perdidos0: null,
    setsFavor: null,
    setsContra: null,
    puntosFavor: null,
    puntosContra: null,
    ...extra,
  }
}

const ANALISIS: AnalisisRival = {
  rival: 'CV Leganés',
  rivalClubIdExterno: null,
  proveedorCode: null,
  totalEquipos: 12,
  hayJornadas: true,
  cifrasRival: cifras({ nombre: 'CV Leganés', posicion: 1, puntos: 27, jugados: 10, ganados: 9, porcentajeVictorias: 90, ganados3: 7, ganados2: 2, setsFavor: 29, setsContra: 8 }),
  cifrasPropias: cifras({ nombre: 'Cadete Negro', posicion: 4, puntos: 15, jugados: 10, ganados: 5, porcentajeVictorias: 50, ganados3: 3, ganados2: 2, setsFavor: 18, setsContra: 18 }),
  valoracion: 'mas_fuerte',
  pocosDatos: false,
  enfrentamientos: [
    { partidoId: 'ida', fechaHora: '2026-11-10T18:00:00Z', esLocal: false, setsFavor: 1, setsContra: 3, detalleSets: null, resultadoManual: true },
  ],
}

const ANALISIS_PROPS = {
  partidoId: 'p1',
  competicionId: 'c1',
  rivalClubIdExterno: null,
  proveedorCode: null,
  equipoNombre: 'Cadete Negro',
}

function renderizar(cargar?: (id: string) => Promise<AnalisisRival | null>, competicionId: string | null = 'c1') {
  const equipo = (
    <EquipoDetallePartido nombre="CV Leganés" escudoSrc={null} propio={false} posicion={5} analisis={{ ...ANALISIS_PROPS, competicionId }} />
  )
  return render(cargar ? <ProveedorAnalisisRival cargar={cargar}>{equipo}</ProveedorAnalisisRival> : equipo)
}

describe('EquipoDetallePartido + AnalisisRivalModal', () => {
  it('muestra la posición con la que llega al partido', () => {
    renderizar()
    expect(screen.getByText('5º en la tabla')).toBeInTheDocument()
  })

  it('sin proveedor o sin competición, el rival no se puede pulsar', () => {
    const { unmount } = renderizar()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    unmount()
    renderizar(vi.fn(), null)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('al pulsar el rival, carga y muestra su análisis', async () => {
    const cargar = vi.fn().mockResolvedValue(ANALISIS)
    renderizar(cargar)
    fireEvent.click(screen.getByRole('button', { name: 'Ver análisis de CV Leganés' }))

    const modal = screen.getByRole('dialog', { name: 'Análisis de CV Leganés' })
    expect(cargar).toHaveBeenCalledWith('p1')
    expect(await within(modal).findByText('Rival más fuerte')).toBeInTheDocument()
    expect(within(modal).getByText('1º de 12 · 27 puntos')).toBeInTheDocument()
    expect(within(modal).queryByText(/hay pocos datos/)).not.toBeInTheDocument()

    const balance = within(modal).getByRole('table', { name: 'Balance' })
    const victorias = within(balance).getByRole('row', { name: /Victorias \/ jugados/ })
    expect(within(victorias).getAllByRole('cell').map((c) => c.textContent)).toEqual(['9 / 10', '5 / 10'])
    expect(within(within(balance).getByRole('row', { name: /Diferencia de sets/ })).getAllByRole('cell')[0]).toHaveTextContent('+21')

    const contundencia = within(modal).getByRole('table', { name: 'Contundencia' })
    expect(within(contundencia).getByRole('row', { name: /Victorias 3-2/ })).toHaveTextContent('22')
    // Sin datos de derrotas en ninguno de los dos: esas filas no salen.
    expect(within(contundencia).queryByRole('row', { name: /Derrotas 2-3/ })).not.toBeInTheDocument()

    expect(within(modal).getByText('10/11/2026')).toBeInTheDocument()
    expect(within(modal).getByText('1 - 3')).toBeInTheDocument()
    expect(within(modal).getByText('Resultado manual')).toBeInTheDocument()
  })

  it('con pocos partidos jugados, avisa de que la estimación puede no ser acertada', async () => {
    renderizar(vi.fn().mockResolvedValue({ ...ANALISIS, pocosDatos: true }))
    fireEvent.click(screen.getByRole('button', { name: 'Ver análisis de CV Leganés' }))
    expect(
      await screen.findByText('Con menos de 5 partidos jugados hay pocos datos: la estimación no tiene por qué ser acertada.')
    ).toBeInTheDocument()
  })

  it('sin valoración (web pública, bugfix #805), solo los datos comparativos', async () => {
    renderizar(vi.fn().mockResolvedValue({ ...ANALISIS, valoracion: null, pocosDatos: false }))
    fireEvent.click(screen.getByRole('button', { name: 'Ver análisis de CV Leganés' }))
    const modal = screen.getByRole('dialog', { name: 'Análisis de CV Leganés' })
    expect(await within(modal).findByRole('table', { name: 'Balance' })).toBeInTheDocument()
    expect(within(modal).getByRole('table', { name: 'Contundencia' })).toBeInTheDocument()
    expect(within(modal).queryByText('Rival más fuerte')).not.toBeInTheDocument()
    expect(within(modal).queryByText(/Orientativa/)).not.toBeInTheDocument()
  })

  it('antes de la primera jornada y sin enfrentamientos', async () => {
    renderizar(vi.fn().mockResolvedValue({ ...ANALISIS, hayJornadas: false, cifrasRival: null, cifrasPropias: null, valoracion: null, enfrentamientos: [] }))
    fireEvent.click(screen.getByRole('button', { name: 'Ver análisis de CV Leganés' }))
    expect(await screen.findByText('Todavía no se ha disputado ninguna jornada.')).toBeInTheDocument()
    expect(screen.getByText('Todavía no os habéis enfrentado en esta competición.')).toBeInTheDocument()
  })

  it('si falla la carga, lo dice', async () => {
    renderizar(vi.fn().mockRejectedValue(new Error('x')))
    fireEvent.click(screen.getByRole('button', { name: 'Ver análisis de CV Leganés' }))
    expect(await screen.findByText('No se ha podido cargar el análisis del rival.')).toBeInTheDocument()
  })
})
