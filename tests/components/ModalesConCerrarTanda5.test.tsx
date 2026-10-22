import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ModalNuevaTemporada from '@/app/admin/temporadas/ModalNuevaTemporada'
import ModalActivarTemporada from '@/app/admin/temporadas/ModalActivarTemporada'
import ModalCerrarTemporada from '@/app/admin/temporadas/ModalCerrarTemporada'
import ModalDatosOrganizador from '@/app/admin/temporadas/ModalDatosOrganizador'
import ModalCompeticion from '@/app/admin/temporadas/[id]/ModalCompeticion'
import EquiposExplorer from '@/app/admin/temporadas/[id]/equipos/EquiposExplorer'
import ModalDorsalPosiciones from '@/app/admin/temporadas/[id]/equipos/[equipoId]/ModalDorsalPosiciones'
import { activarTemporada, cerrarTemporada } from '@/app/admin/temporadas/actions'
import { borrarCompeticion } from '@/app/admin/temporadas/competicionesCrudActions'
import { crearEquipo } from '@/app/admin/temporadas/[id]/equipos/actions'
import { guardarDorsalYPosicionesDeportista } from '@/app/admin/temporadas/[id]/equipos/[equipoId]/deportistasActions'
import type { CompeticionRow } from '@/lib/temporadas/competicionesDeTemporada'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))
vi.mock('@/app/admin/temporadas/actions', () => ({
  activarTemporada: vi.fn(),
  cerrarTemporada: vi.fn(),
  crearTemporada: vi.fn(),
  obtenerOrganizadoresParaNuevaTemporada: vi.fn(() => new Promise(() => {})),
}))
vi.mock('@/app/admin/temporadas/competicionesSincronizacionActions', () => ({
  sincronizarCompeticionAction: vi.fn(),
  obtenerClasificacionCompeticionAction: vi.fn(async () => ({ ok: true, filas: [] })),
}))
vi.mock('@/app/admin/temporadas/competicionesCrudActions', () => ({
  actualizarCompeticion: vi.fn(),
  actualizarReglasCompeticion: vi.fn(),
  borrarCompeticion: vi.fn(),
}))
vi.mock('@/app/admin/temporadas/competicionesCatalogoActions', () => ({
  actualizarCatalogoDeProveedor: vi.fn(),
}))
vi.mock('@/app/admin/temporadas/[id]/equipos/actions', () => ({
  crearEquipo: vi.fn(),
  actualizarEquipo: vi.fn(),
  borrarEquipo: vi.fn(),
}))
vi.mock('@/app/admin/temporadas/[id]/equipos/[equipoId]/deportistasActions', () => ({
  guardarDorsalYPosicionesDeportista: vi.fn(),
}))

// Feature #782 (tanda 5): la `X` de esquina cierra los modales de Temporadas igual
// que su «Volver»/«Cancelar» — y, mientras guardan (botón deshabilitado), no hace nada.
function pulsarX() {
  // La `X` es lo primero del panel; el propio modal puede tener además un «Cerrar».
  fireEvent.click(screen.getAllByRole('button', { name: 'Cerrar' })[0])
}

const TEMPORADA = { id: 't1', nombre: 'Temporada 2025/2026', fecha_inicio: '2025-09-01', fecha_fin: '2026-06-30', activa: false, cerrada: false }

const COMPETICION: CompeticionRow = {
  id: 'comp-1',
  equipoId: 'equipo-1',
  equipoNombre: 'Infantil A',
  proveedorId: 'prov-manual',
  proveedorNombre: 'Manual',
  proveedorCode: 'manual',
  proveedorEscudo: null,
  categoria: 'Infantil',
  genero: 'Femenino',
  division: 'Primera',
  grupo: '3',
  nombre: null,
  tipoCompeticion: null,
  estadoSync: 'pendiente',
  ultimaSincronizacionEn: null,
  ultimoError: null,
  tienePartidoFinalizado: false,
  externalId: 'manual-1',
  creadaEn: '2026-09-01T10:00:00.000Z',
  modalidad: 'pista',
  setsPorPartido: 5,
  fechaFin: null,
  terminada: false,
}

function renderCompeticion(props: Partial<React.ComponentProps<typeof ModalCompeticion>> = {}) {
  const onCerrar = vi.fn()
  render(
    <ModalCompeticion
      temporadaId="t1"
      competiciones={[COMPETICION]}
      equipos={[{ id: 'equipo-1', nombre: 'Infantil A', entrenadorPrincipalId: null }]}
      proveedores={[{ id: 'prov-manual', code: 'manual', nombre: 'Manual', tipo: 'manual' }]}
      catalogo={[]}
      onCerrar={onCerrar}
      onSincronizado={vi.fn()}
      onBorrado={vi.fn()}
      temporadaCerrada={false}
      {...props}
    />
  )
  return onCerrar
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('Tanda 5 de la X de cerrar (#782)', () => {
  it('ModalNuevaTemporada', () => {
    const onCerrar = vi.fn()
    render(<ModalNuevaTemporada onCerrar={onCerrar} />)
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })

  it('ModalActivarTemporada: cierra con la X, pero no mientras activa', async () => {
    const onCerrar = vi.fn()
    const { unmount } = render(<ModalActivarTemporada candidatas={[TEMPORADA]} onCerrar={onCerrar} />)
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
    unmount()

    onCerrar.mockClear()
    let terminar: (r: { ok: false; error: string }) => void = () => {}
    vi.mocked(activarTemporada).mockReturnValue(new Promise((resolver) => (terminar = resolver as typeof terminar)))
    render(<ModalActivarTemporada candidatas={[TEMPORADA]} onCerrar={onCerrar} />)
    fireEvent.click(screen.getByRole('button', { name: /^Activar/ }))
    await screen.findByRole('button', { name: /…$/ })
    pulsarX()
    expect(onCerrar).not.toHaveBeenCalled()
    terminar({ ok: false, error: 'fallo' })
  })

  it('ModalCerrarTemporada: cierra con la X, pero no mientras cierra', async () => {
    const onCerrar = vi.fn()
    const { unmount } = render(<ModalCerrarTemporada temporadaId="t1" temporadaNombre="2025/2026" onCerrar={onCerrar} />)
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
    unmount()

    onCerrar.mockClear()
    let terminar: (r: { ok: false; error: string }) => void = () => {}
    vi.mocked(cerrarTemporada).mockReturnValue(new Promise((resolver) => (terminar = resolver as typeof terminar)))
    render(<ModalCerrarTemporada temporadaId="t1" temporadaNombre="2025/2026" onCerrar={onCerrar} />)
    fireEvent.click(screen.getByRole('button', { name: /^Cerrar temporada/ }))
    await screen.findByRole('button', { name: /…$/ })
    pulsarX()
    expect(onCerrar).not.toHaveBeenCalled()
    terminar({ ok: false, error: 'fallo' })
  })

  it('ModalDatosOrganizador', () => {
    const onCerrar = vi.fn()
    render(
      <ModalDatosOrganizador
        organizador={{ proveedorId: 'p', code: 'fmvb', nombre: 'FMVB', descripcion: null, escudoUrl: null, campos: [], ofreceActa: false, admiteActa: false }}
        configuracion={{}}
        onAceptar={vi.fn()}
        onCerrar={onCerrar}
      />
    )
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })

  it('ModalCompeticion: «Editar competición»', () => {
    const onCerrar = renderCompeticion()
    fireEvent.click(screen.getByRole('button', { name: /Editar/ }))
    expect(screen.getByRole('dialog', { name: 'Editar competición' })).toBeInTheDocument()
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })

  it('ModalCompeticion: «Borrar competición» cierra con la X, pero no mientras borra', async () => {
    const onCerrar = renderCompeticion({ inicialBorrado: true })
    expect(screen.getByRole('dialog', { name: 'Borrar competición' })).toBeInTheDocument()
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)

    onCerrar.mockClear()
    let terminar: (r: { ok: false; error: string }) => void = () => {}
    vi.mocked(borrarCompeticion).mockReturnValue(new Promise((resolver) => (terminar = resolver as typeof terminar)))
    fireEvent.click(screen.getAllByRole('button', { name: 'Borrar competición' }).at(-1)!)
    await screen.findByRole('button', { name: 'Borrando…' })
    pulsarX()
    expect(onCerrar).not.toHaveBeenCalled()
    terminar({ ok: false, error: 'fallo' })
  })

  it('EquiposExplorer: «Nuevo equipo» cierra con la X, pero no mientras guarda', async () => {
    const temporada = { id: 't1', nombre: 'Temporada 2025/2026', cerrada: false }
    const filtros = { tipoLiga: '', categoria: '', genero: '', competicion: '' as const }
    render(<EquiposExplorer temporada={temporada} equipos={[]} filtrosIniciales={filtros} abrirAlta />)
    expect(screen.getByRole('dialog', { name: 'Nuevo equipo' })).toBeInTheDocument()
    pulsarX()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    let terminar: (r: { ok: false; error: string }) => void = () => {}
    vi.mocked(crearEquipo).mockReturnValue(new Promise((resolver) => (terminar = resolver as typeof terminar)))
    fireEvent.click(screen.getAllByRole('button', { name: /Nuevo equipo/ })[0])
    fireEvent.change(screen.getByLabelText('Nombre del equipo'), { target: { value: 'Infantil A' } })
    fireEvent.change(screen.getByLabelText('Tipo de liga'), { target: { value: 'federado' } })
    fireEvent.change(screen.getByLabelText('Categoría'), { target: { value: 'infantil' } })
    fireEvent.change(screen.getByLabelText('Género'), { target: { value: 'femenino' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear equipo' }))
    await screen.findByRole('button', { name: 'Guardando…' })
    pulsarX()
    expect(screen.getByRole('dialog', { name: 'Nuevo equipo' })).toBeInTheDocument()
    terminar({ ok: false, error: 'fallo' })
  })

  it('ModalDorsalPosiciones: cierra con la X, pero no mientras guarda', async () => {
    const onCerrar = vi.fn()
    const props = { equipoDeportistaId: 'ed1', nombre: 'Ana Ruiz', dorsalCamiseta: 4, posiciones: [], onCerrar, onGuardado: vi.fn() }
    const { unmount } = render(<ModalDorsalPosiciones {...props} />)
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
    unmount()

    onCerrar.mockClear()
    let terminar: (r: { ok: false; error: string }) => void = () => {}
    vi.mocked(guardarDorsalYPosicionesDeportista).mockReturnValue(new Promise((resolver) => (terminar = resolver as typeof terminar)))
    render(<ModalDorsalPosiciones {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await screen.findByRole('button', { name: 'Guardando…' })
    pulsarX()
    expect(onCerrar).not.toHaveBeenCalled()
    terminar({ ok: false, error: 'fallo' })
  })
})
