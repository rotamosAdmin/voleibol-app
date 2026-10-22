import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BloqueCompeticionesTemporada from '@/app/admin/temporadas/[id]/BloqueCompeticionesTemporada'
import type { CompeticionRow } from '@/lib/temporadas/competicionesDeTemporada'
import type { EquipoOpcion } from '@/lib/partidos/gestionPartidos'
import { sincronizarCompeticionAction, sincronizarTemporadaAction } from '@/app/admin/temporadas/competicionesSincronizacionActions'

// Feature #754: columna «Competiciones de la temporada» (mockup
// docs/mockups/seasons/Temporadas_Desktop.png).

const router = { refresh: vi.fn(), push: vi.fn() }
vi.mock('next/navigation', () => ({ useRouter: () => router }))

vi.mock('@/app/admin/temporadas/competicionesSincronizacionActions', () => ({
  sincronizarCompeticionAction: vi.fn(),
  sincronizarTemporadaAction: vi.fn(),
}))

vi.mock('@/app/admin/temporadas/[id]/ModalCompeticion', () => ({
  default: ({ competiciones }: { competiciones: CompeticionRow[] }) => <p>modal-competicion {competiciones.map((c) => c.id).join(',')}</p>,
}))

const EQUIPO: EquipoOpcion = { id: 'equipo-1', nombre: 'Senior A', entrenadorPrincipalId: null }

function competicion(id: string, datos: Partial<CompeticionRow> = {}): CompeticionRow {
  return {
    id,
    equipoId: `equipo-${id}`,
    equipoNombre: `Equipo ${id}`,
    proveedorId: 'prov-fmvb',
    proveedorNombre: 'FMVB',
    proveedorCode: 'fmvb',
    proveedorEscudo: '/organizadores/fmvb.png',
    externalId: `ext-${id}`,
    categoria: null,
    genero: null,
    division: null,
    grupo: null,
    nombre: `Liga ${id}`,
    tipoCompeticion: null,
    estadoSync: 'sincronizado',
    ultimaSincronizacionEn: null,
    ultimoError: null,
    tienePartidoFinalizado: false,
    creadaEn: '2026-09-01T10:00:00.000Z',
    modalidad: 'pista',
    setsPorPartido: 5,
    fechaFin: null,
    terminada: false,
    ...datos,
  }
}

function renderBloque(competiciones: CompeticionRow[], props: Partial<React.ComponentProps<typeof BloqueCompeticionesTemporada>> = {}) {
  return render(
    <BloqueCompeticionesTemporada
      temporadaId="t1"
      temporadaCerrada={false}
      competiciones={competiciones}
      equipos={[EQUIPO]}
      proveedores={[]}
      catalogo={[]}
      {...props}
    />
  )
}

describe('BloqueCompeticionesTemporada (feature #754)', () => {
  beforeEach(() => {
    router.push.mockReset()
    router.refresh.mockReset()
    vi.mocked(sincronizarCompeticionAction).mockReset()
    vi.mocked(sincronizarTemporadaAction).mockReset()
  })

  it('cuenta las competiciones por estado y enlaza «Con errores» al listado filtrado', () => {
    renderBloque([
      competicion('a'),
      competicion('b', { estadoSync: 'pendiente' }),
      competicion('c', { estadoSync: 'error' }),
      competicion('d', { estadoSync: 'error' }),
    ])

    const kpi = (titulo: string) => screen.getByText(titulo).parentElement as HTMLElement
    expect(within(kpi('Competiciones totales')).getByText('4')).toBeInTheDocument()
    expect(within(kpi('Sincronizadas')).getByText('1')).toBeInTheDocument()
    expect(within(kpi('Pendientes')).getByText('1')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Con errores\s*2/ })).toHaveAttribute('href', '/admin/temporadas/t1/competiciones?estado=error')
  })

  it('sin errores, «Con errores» no es un enlace', () => {
    renderBloque([competicion('a')])

    expect(screen.queryByRole('link', { name: /Con errores/ })).not.toBeInTheDocument()
  })

  it('agrupa los equipos de una misma competición, muestra las 5 más recientes y abre su detalle', async () => {
    const usuario = userEvent.setup()
    const filas = [
      competicion('1', { creadaEn: '2026-09-01T00:00:00.000Z' }),
      competicion('2', { creadaEn: '2026-09-02T00:00:00.000Z' }),
      competicion('3', { creadaEn: '2026-09-03T00:00:00.000Z' }),
      competicion('4', { creadaEn: '2026-09-04T00:00:00.000Z' }),
      competicion('5', { creadaEn: '2026-09-05T00:00:00.000Z', estadoSync: 'error' }),
      competicion('6', { creadaEn: '2026-09-06T00:00:00.000Z', externalId: 'compartida', nombre: 'Liga compartida' }),
      competicion('7', { creadaEn: '2026-09-07T00:00:00.000Z', externalId: 'compartida', nombre: 'Liga compartida' }),
    ]
    renderBloque(filas)

    const filasLista = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(filasLista).toHaveLength(5)
    expect(filasLista[0]).toHaveTextContent('Liga compartida')
    expect(filasLista[0]).toHaveTextContent('2 equipos')
    expect(filasLista[1]).toHaveTextContent('Liga 5')
    expect(filasLista[1]).toHaveTextContent('Con errores')
    expect(filasLista[4]).toHaveTextContent('Liga 2')
    expect(screen.queryByText('Liga 1')).not.toBeInTheDocument()

    await usuario.click(within(filasLista[0]).getByRole('button', { name: /^Liga compartida/ }))
    expect(screen.getByText(/modal-competicion/)).toHaveTextContent('modal-competicion 6,7')
  })

  it('el RefreshCw de una fila sincroniza todas las filas de esa competición', async () => {
    const usuario = userEvent.setup()
    vi.mocked(sincronizarCompeticionAction).mockResolvedValue({ ok: true })
    renderBloque([
      competicion('6', { externalId: 'compartida', nombre: 'Liga compartida' }),
      competicion('7', { externalId: 'compartida', nombre: 'Liga compartida' }),
    ])

    await usuario.click(screen.getByRole('button', { name: 'Actualizar Liga compartida' }))

    expect(sincronizarCompeticionAction).toHaveBeenCalledTimes(2)
    expect(sincronizarCompeticionAction).toHaveBeenCalledWith('6')
    expect(sincronizarCompeticionAction).toHaveBeenCalledWith('7')
    expect(await screen.findByRole('status')).toHaveTextContent('Liga compartida actualizada.')
    expect(router.refresh).toHaveBeenCalled()
  })

  it('si falla la sincronización de una fila, muestra el error', async () => {
    const usuario = userEvent.setup()
    vi.mocked(sincronizarCompeticionAction).mockResolvedValue({ ok: false, error: 'No se ha podido sincronizar: sin respuesta' })
    renderBloque([competicion('a')])

    await usuario.click(screen.getByRole('button', { name: 'Actualizar Liga a' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Liga a · No se ha podido sincronizar: sin respuesta')
  })

  it('el RefreshCw del título actualiza todas las competiciones de la temporada', async () => {
    const usuario = userEvent.setup()
    vi.mocked(sincronizarTemporadaAction).mockResolvedValue({ ok: true, sincronizadas: 3, errores: 1 })
    renderBloque([competicion('a')])

    await usuario.click(screen.getByRole('button', { name: 'Actualizar todas las competiciones' }))

    expect(sincronizarTemporadaAction).toHaveBeenCalledWith('t1')
    expect(await screen.findByRole('status')).toHaveTextContent('3 competiciones revisadas, 1 con error.')
  })

  it('cada competición lleva el logo de su organizador; sin él, la copa (feature #762)', () => {
    renderBloque([competicion('a'), competicion('b', { proveedorCode: 'manual', proveedorId: 'prov-manual', proveedorEscudo: null })])

    const [conLogo, sinLogo] = screen.getAllByRole('listitem')
    expect(conLogo.querySelector('img')).toHaveAttribute('src', '/organizadores/fmvb.png')
    expect(sinLogo.querySelector('img')).toBeNull()
    expect(sinLogo.querySelector('svg.lucide-trophy')).not.toBeNull()
  })

  it('sin RefreshCw para competiciones manuales ni en una temporada cerrada', () => {
    const { unmount } = renderBloque([competicion('a', { proveedorCode: 'manual' })])
    expect(screen.queryByRole('button', { name: /^Actualizar/ })).not.toBeInTheDocument()
    unmount()

    renderBloque([competicion('b')], { temporadaCerrada: true })
    expect(screen.queryByRole('button', { name: /^Actualizar/ })).not.toBeInTheDocument()
  })

  it('«Gestionar competiciones» y «Ver todas» llevan al listado', async () => {
    const usuario = userEvent.setup()
    renderBloque([competicion('a')])

    expect(screen.getByRole('link', { name: /Ver todas las competiciones/ })).toHaveAttribute('href', '/admin/temporadas/t1/competiciones')
    await usuario.click(screen.getByRole('button', { name: 'Gestionar competiciones' }))
    expect(router.push).toHaveBeenCalledWith('/admin/temporadas/t1/competiciones')
  })

  it('sin competiciones, EmptyState con «Nueva competición» que abre el alta del listado', async () => {
    const usuario = userEvent.setup()
    renderBloque([])

    expect(screen.getByText('Sin competiciones')).toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: /Nueva competición/ }))
    expect(router.push).toHaveBeenCalledWith('/admin/temporadas/t1/competiciones?nuevo=1')
  })

  it('con la temporada cerrada (o sin equipos), sin «Nueva competición»', () => {
    renderBloque([], { temporadaCerrada: true })
    expect(screen.queryByRole('button', { name: /Nueva competición/ })).not.toBeInTheDocument()
  })
})
