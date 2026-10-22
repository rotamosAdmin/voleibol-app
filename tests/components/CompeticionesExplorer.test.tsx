import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import CompeticionesExplorer from '@/app/admin/temporadas/[id]/competiciones/CompeticionesExplorer'
import type { CompeticionRow, ProveedorOpcion } from '@/lib/temporadas/competicionesDeTemporada'
import type { EquipoOpcion } from '@/lib/partidos/gestionPartidos'
import { sincronizarCompeticionAction, sincronizarTemporadaAction } from '@/app/admin/temporadas/competicionesSincronizacionActions'

// Feature #754: listado completo de competiciones de la temporada (antes la
// sección `CompeticionesDeTemporada`, issue #359), con sus mismas acciones.

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))

// Mockear los sub-componentes que traen su propia Server Action para no
// arrastrarla aquí; el modal pinta las filas que recibe.
vi.mock('@/app/admin/temporadas/[id]/FormularioCompeticion', () => ({ default: () => <p>formulario-nueva-competicion</p> }))
vi.mock('@/app/admin/temporadas/[id]/ModalCompeticion', () => ({
  default: ({ competiciones, inicialId, inicialBorrado }: { competiciones: CompeticionRow[]; inicialId?: string; inicialBorrado?: boolean }) => (
    <p>
      modal-competicion {competiciones.map((c) => c.id).join(',')} inicial {inicialId}
      {inicialBorrado ? ' borrar' : ''}
    </p>
  ),
}))

vi.mock('@/app/admin/temporadas/competicionesSincronizacionActions', () => ({
  sincronizarCompeticionAction: vi.fn(),
  sincronizarTemporadaAction: vi.fn(),
}))

const TEMPORADA = { id: 'temporada-1', nombre: 'Temporada 2026/2027', cerrada: false }

function selectDeFiltro(etiqueta: string): HTMLSelectElement {
  const candidato = screen.getAllByText(etiqueta).find((el) => el.tagName === 'SPAN')
  const select = candidato?.parentElement?.querySelector('select')
  if (!select) throw new Error(`No se encontró el filtro "${etiqueta}"`)
  return select as HTMLSelectElement
}

const EQUIPO_A: EquipoOpcion = { id: 'equipo-a', nombre: 'Infantil A', entrenadorPrincipalId: null }
const EQUIPO_B: EquipoOpcion = { id: 'equipo-b', nombre: 'Cadete B', entrenadorPrincipalId: null }

const PROVEEDOR_MANUAL: ProveedorOpcion = { id: 'prov-manual', code: 'manual', nombre: 'Manual', tipo: 'manual' }
const PROVEEDOR_FMVB: ProveedorOpcion = { id: 'prov-fmvb', code: 'fmvb', nombre: 'Federación Madrileña de Voleibol', tipo: 'federacion' }

const COMPETICION_MANUAL: CompeticionRow = {
  id: 'comp-1',
  equipoId: EQUIPO_A.id,
  equipoNombre: EQUIPO_A.nombre,
  proveedorId: PROVEEDOR_MANUAL.id,
  proveedorNombre: PROVEEDOR_MANUAL.nombre,
  proveedorCode: PROVEEDOR_MANUAL.code,
  proveedorEscudo: null,
  externalId: 'manual-1',
  categoria: 'Infantil',
  genero: 'Femenino',
  division: null,
  grupo: null,
  nombre: 'Liga Manual',
  tipoCompeticion: null,
  estadoSync: 'pendiente',
  ultimaSincronizacionEn: null,
  ultimoError: null,
  tienePartidoFinalizado: false,
  creadaEn: '2026-09-01T10:00:00.000Z',
  modalidad: 'pista',
  setsPorPartido: 5,
  fechaFin: null,
  terminada: false,
}

const COMPETICION_FMVB: CompeticionRow = {
  ...COMPETICION_MANUAL,
  id: 'comp-2',
  equipoId: EQUIPO_B.id,
  equipoNombre: EQUIPO_B.nombre,
  proveedorId: PROVEEDOR_FMVB.id,
  proveedorNombre: PROVEEDOR_FMVB.nombre,
  proveedorCode: PROVEEDOR_FMVB.code,
  proveedorEscudo: '/organizadores/fmvb.png',
  externalId: 'fmvb-1',
  nombre: 'Liga FMVB',
  estadoSync: 'error',
  ultimoError: 'El organizador no respondió',
}

function renderExplorer(props: Partial<React.ComponentProps<typeof CompeticionesExplorer>> = {}) {
  return render(
    <CompeticionesExplorer
      temporada={TEMPORADA}
      competiciones={[COMPETICION_MANUAL, COMPETICION_FMVB]}
      equipos={[EQUIPO_A, EQUIPO_B]}
      organizadores={[PROVEEDOR_FMVB, PROVEEDOR_MANUAL].map((p) => ({ id: p.id, nombre: p.nombre }))}
      proveedores={[PROVEEDOR_MANUAL, PROVEEDOR_FMVB]}
      catalogo={[]}
      filtrosIniciales={{ equipo: '', organizador: '', estado: '' }}
      abrirAlta={false}
      {...props}
    />
  )
}

describe('CompeticionesExplorer (feature #754)', () => {
  beforeEach(() => {
    vi.mocked(sincronizarCompeticionAction).mockReset()
    vi.mocked(sincronizarTemporadaAction).mockReset()
  })

  it('sin equipos en la temporada, muestra el estado vacío sin alta', () => {
    renderExplorer({ competiciones: [], equipos: [] })

    expect(screen.getByText(/todavía no tiene ningún equipo/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Nueva competición/i })).not.toBeInTheDocument()
  })

  it('con equipos pero sin competiciones, ofrece el alta y abre el formulario', async () => {
    const usuario = userEvent.setup()
    renderExplorer({ competiciones: [] })

    expect(screen.getByText(/todavía no hay ninguna competición enlazada/i)).toBeInTheDocument()
    await usuario.click(screen.getAllByRole('button', { name: /Nueva competición/i })[0])
    expect(screen.getByText('formulario-nueva-competicion')).toBeInTheDocument()
  })

  // Feature #764: borrar desde la fila y competiciones terminadas.
  it('feature #764: «Borrar» de la fila abre el detalle en la confirmación de borrado', async () => {
    const usuario = userEvent.setup()
    renderExplorer()

    await usuario.click(screen.getAllByRole('button', { name: `Borrar ${EQUIPO_B.nombre}` })[0])

    expect(screen.getByText(`modal-competicion ${COMPETICION_FMVB.id} inicial ${COMPETICION_FMVB.id} borrar`)).toBeInTheDocument()
  })

  it('feature #764: temporada cerrada, sin «Borrar» en la fila', () => {
    renderExplorer({ temporada: { ...TEMPORADA, cerrada: true } })

    expect(screen.queryByRole('button', { name: /^Borrar/ })).not.toBeInTheDocument()
  })

  it('feature #764: una competición terminada muestra la fecha y no ofrece sincronizarla', () => {
    renderExplorer({ competiciones: [{ ...COMPETICION_FMVB, fechaFin: '2026-05-31', terminada: true }] })

    expect(screen.getAllByText('Terminada el 31/05/2026').length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: /Sincronizar ahora/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Actualizar todo/ })).not.toBeInTheDocument()
  })

  it('?nuevo=1 abre el alta al entrar', () => {
    renderExplorer({ abrirAlta: true })

    expect(screen.getByText('formulario-nueva-competicion')).toBeInTheDocument()
  })

  // Issue #513: la columna "Competición" antepone el tipo cuando lo hay.
  it('la columna "Competición" antepone el tipo de competición cuando lo hay', () => {
    renderExplorer({ competiciones: [{ ...COMPETICION_FMVB, tipoCompeticion: 'Copa CAM' }] })

    expect(screen.getAllByText('Copa CAM · Liga FMVB').length).toBeGreaterThan(0)
  })

  it('filtra por equipo, organizador y estado', async () => {
    const usuario = userEvent.setup()
    renderExplorer()

    // DataTable monta a la vez la fila de escritorio y la tarjeta móvil
    // (oculta por CSS, no por el DOM), de ahí `getAllByText`.
    expect(screen.getAllByText('Liga Manual').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Liga FMVB').length).toBeGreaterThan(0)

    await usuario.selectOptions(selectDeFiltro('Equipo'), EQUIPO_A.id)
    expect(screen.getAllByText('Liga Manual').length).toBeGreaterThan(0)
    expect(screen.queryByText('Liga FMVB')).not.toBeInTheDocument()

    await usuario.selectOptions(selectDeFiltro('Equipo'), '')
    await usuario.selectOptions(selectDeFiltro('Organizador'), PROVEEDOR_FMVB.id)
    expect(screen.queryByText('Liga Manual')).not.toBeInTheDocument()
    expect(screen.getAllByText('Liga FMVB').length).toBeGreaterThan(0)

    await usuario.selectOptions(selectDeFiltro('Organizador'), '')
    await usuario.selectOptions(selectDeFiltro('Estado'), 'pendiente')
    expect(screen.getAllByText('Liga Manual').length).toBeGreaterThan(0)
    expect(screen.queryByText('Liga FMVB')).not.toBeInTheDocument()
  })

  it('arranca con los filtros de la URL (?estado=error desde el bloque) y muestra el motivo del error', () => {
    renderExplorer({ filtrosIniciales: { equipo: '', organizador: '', estado: 'error' } })

    expect(screen.queryByText('Liga Manual')).not.toBeInTheDocument()
    expect(screen.getAllByText('Liga FMVB').length).toBeGreaterThan(0)
    expect(screen.getAllByText('El organizador no respondió').length).toBeGreaterThan(0)
  })

  it('abre el detalle con todas las filas de la misma competición y la pulsada como inicial', async () => {
    const usuario = userEvent.setup()
    const otroEquipo: CompeticionRow = { ...COMPETICION_FMVB, id: 'comp-3', equipoId: EQUIPO_A.id, equipoNombre: EQUIPO_A.nombre }
    renderExplorer({ competiciones: [COMPETICION_MANUAL, COMPETICION_FMVB, otroEquipo] })

    await usuario.click(screen.getAllByRole('button', { name: `Ver detalle ${EQUIPO_B.nombre}` })[0])
    expect(screen.getByText(/modal-competicion/)).toHaveTextContent('modal-competicion comp-2,comp-3 inicial comp-2')
  })

  it('oculta «Sincronizar ahora» y «Actualizar todo» si solo hay competiciones manuales', () => {
    renderExplorer({ competiciones: [COMPETICION_MANUAL] })

    expect(screen.queryByRole('button', { name: /Sincronizar ahora/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Actualizar todo/i })).not.toBeInTheDocument()
  })

  it('issue #361: con la temporada cerrada, sin alta ni sincronización aunque el proveedor no sea manual', () => {
    renderExplorer({ temporada: { ...TEMPORADA, cerrada: true } })

    expect(screen.queryByRole('button', { name: /Nueva competición/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Sincronizar ahora/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Actualizar todo/i })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Ver detalle/i }).length).toBeGreaterThan(0)
  })

  it('sincroniza una competición desde su fila y avisa del resultado', async () => {
    const usuario = userEvent.setup()
    vi.mocked(sincronizarCompeticionAction).mockResolvedValue({ ok: true })
    renderExplorer()

    await usuario.click(screen.getAllByRole('button', { name: `Sincronizar ahora ${EQUIPO_B.nombre}` })[0])

    expect(sincronizarCompeticionAction).toHaveBeenCalledWith(COMPETICION_FMVB.id)
    expect(await screen.findByRole('status')).toHaveTextContent('Cadete B: Liga FMVB actualizada.')
  })

  it('si falla la sincronización de una fila, muestra el error', async () => {
    const usuario = userEvent.setup()
    vi.mocked(sincronizarCompeticionAction).mockResolvedValue({ ok: false, error: 'No se ha podido sincronizar: sin respuesta' })
    renderExplorer()

    await usuario.click(screen.getAllByRole('button', { name: `Sincronizar ahora ${EQUIPO_B.nombre}` })[0])

    expect(await screen.findByRole('status')).toHaveTextContent('Cadete B: No se ha podido sincronizar: sin respuesta')
  })

  // Issue #494 (épica #486): «Actualizar todo» sincroniza la temporada entera.
  describe('«Actualizar todo»', () => {
    it('sincroniza toda la temporada y muestra el resumen', async () => {
      const usuario = userEvent.setup()
      vi.mocked(sincronizarTemporadaAction).mockResolvedValue({ ok: true, sincronizadas: 2, errores: 0 })
      renderExplorer()

      await usuario.click(screen.getByRole('button', { name: /Actualizar todo/i }))

      expect(sincronizarTemporadaAction).toHaveBeenCalledWith(TEMPORADA.id)
      expect(await screen.findByRole('status')).toHaveTextContent('2 competiciones actualizadas.')
    })

    it('con errores, dice cuántas fallaron y cómo verlas', async () => {
      const usuario = userEvent.setup()
      vi.mocked(sincronizarTemporadaAction).mockResolvedValue({ ok: true, sincronizadas: 3, errores: 1 })
      renderExplorer()

      await usuario.click(screen.getByRole('button', { name: /Actualizar todo/i }))

      expect(await screen.findByRole('status')).toHaveTextContent('3 competiciones revisadas, 1 con error.')
    })

    it('muestra el error si la sincronización masiva falla', async () => {
      const usuario = userEvent.setup()
      vi.mocked(sincronizarTemporadaAction).mockResolvedValue({ ok: false, error: 'No se ha podido sincronizar todo.' })
      renderExplorer()

      await usuario.click(screen.getByRole('button', { name: /Actualizar todo/i }))

      expect(await screen.findByText('No se ha podido sincronizar todo.')).toBeInTheDocument()
    })
  })
})
