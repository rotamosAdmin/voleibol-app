import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ModalCompeticion from '@/app/admin/temporadas/[id]/ModalCompeticion'
import type { CompeticionRow, ClasificacionRow, ProveedorOpcion } from '@/app/admin/temporadas/[id]/CompeticionesDeTemporada'
import type { EquipoOpcion } from '@/app/admin/temporadas/[id]/PartidosDeTemporada'
import { sincronizarCompeticionAction, actualizarCompeticion, borrarCompeticion } from '@/app/admin/temporadas/competicionesActions'

// DataTable (Clasificación) llama a useRouter() incondicionalmente aunque no
// se use `filaHref` aquí — mismo mock que PartidosDeTemporada.test.tsx.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))

vi.mock('@/app/admin/temporadas/competicionesActions', () => ({
  sincronizarCompeticionAction: vi.fn(),
  actualizarCompeticion: vi.fn(),
  actualizarCatalogoDeProveedor: vi.fn(),
  borrarCompeticion: vi.fn(),
}))

const EQUIPO: EquipoOpcion = { id: 'equipo-1', nombre: 'Infantil A', entrenadorPrincipalId: null }
const PROVEEDOR_MANUAL: ProveedorOpcion = { id: 'prov-manual', code: 'manual', nombre: 'Manual', tipo: 'manual' }
const PROVEEDOR_FMVB: ProveedorOpcion = { id: 'prov-fmvb', code: 'fmvb', nombre: 'FMVB', tipo: 'federacion' }

const COMPETICION_FMVB: CompeticionRow = {
  id: 'comp-1',
  equipoId: 'equipo-1',
  equipoNombre: 'Infantil A',
  proveedorId: 'prov-fmvb',
  proveedorNombre: 'FMVB',
  proveedorCode: 'fmvb',
  categoria: 'Infantil',
  genero: 'Femenino',
  division: 'Primera',
  grupo: '3',
  nombre: null,
  tipoCompeticion: null,
  estadoSync: 'error',
  ultimaSincronizacionEn: null,
  ultimoError: 'La API no respondió',
  tienePartidoFinalizado: false,
}

const COMPETICION_MANUAL: CompeticionRow = {
  ...COMPETICION_FMVB,
  id: 'comp-2',
  proveedorId: 'prov-manual',
  proveedorNombre: 'Manual',
  proveedorCode: 'manual',
  estadoSync: 'pendiente',
  ultimoError: null,
}

const CLASIFICACION: ClasificacionRow[] = [
  { competicionId: COMPETICION_FMVB.id, equipoNombre: 'Rival FC', equipoId: null, posicion: 1, puntos: 10, partidosJugados: 5, partidosGanados: 5, partidosPerdidos: 0 },
]

function renderModal(props: Partial<React.ComponentProps<typeof ModalCompeticion>> = {}) {
  return render(
    <ModalCompeticion
      competicion={COMPETICION_FMVB}
      clasificacion={[]}
      equipos={[EQUIPO]}
      proveedores={[PROVEEDOR_MANUAL, PROVEEDOR_FMVB]}
      catalogo={[]}
      onCerrar={vi.fn()}
      onSincronizado={vi.fn()}
      onBorrado={vi.fn()}
      temporadaCerrada={false}
      {...props}
    />
  )
}

describe('ModalCompeticion (issue #359)', () => {
  beforeEach(() => {
    vi.mocked(sincronizarCompeticionAction).mockReset()
    vi.mocked(actualizarCompeticion).mockReset()
    vi.mocked(borrarCompeticion).mockReset()
  })

  it('muestra el último error de sincronización', () => {
    renderModal()

    expect(screen.getByText('La API no respondió')).toBeInTheDocument()
  })

  it('sin clasificación, muestra el estado vacío', () => {
    renderModal()

    expect(screen.getByText('Sin clasificación')).toBeInTheDocument()
  })

  it('con clasificación, la muestra en la tabla', () => {
    renderModal({ clasificacion: CLASIFICACION })

    expect(screen.getByText('Rival FC')).toBeInTheDocument()
    expect(screen.getByText('10')).toBeInTheDocument()
  })

  it('oculta "Sincronizar ahora" para proveedor manual', () => {
    renderModal({ competicion: COMPETICION_MANUAL })

    expect(screen.queryByRole('button', { name: /Sincronizar ahora/i })).not.toBeInTheDocument()
  })

  it('issue #361: con la temporada cerrada, oculta "Sincronizar ahora", "Editar" y "Borrar" aunque el proveedor no sea manual', () => {
    renderModal({ temporadaCerrada: true })

    expect(screen.queryByRole('button', { name: /Sincronizar ahora/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Editar/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Borrar/i })).not.toBeInTheDocument()
  })

  it('sincroniza y avisa al padre cuando termina bien', async () => {
    const usuario = userEvent.setup()
    const onSincronizado = vi.fn()
    vi.mocked(sincronizarCompeticionAction).mockResolvedValue({ ok: true })
    renderModal({ onSincronizado })

    await usuario.click(screen.getByRole('button', { name: /Sincronizar ahora/i }))

    await waitFor(() => expect(onSincronizado).toHaveBeenCalled())
    expect(sincronizarCompeticionAction).toHaveBeenCalledWith(COMPETICION_FMVB.id)
  })

  it('si falla la sincronización, muestra el error sin cerrar', async () => {
    const usuario = userEvent.setup()
    const onSincronizado = vi.fn()
    vi.mocked(sincronizarCompeticionAction).mockResolvedValue({ ok: false, error: 'No se ha podido sincronizar: timeout' })
    renderModal({ onSincronizado })

    await usuario.click(screen.getByRole('button', { name: /Sincronizar ahora/i }))

    await waitFor(() => expect(screen.getByText(/No se ha podido sincronizar: timeout/)).toBeInTheDocument())
    expect(onSincronizado).not.toHaveBeenCalled()
  })

  // Issue #489: edición de competición ya enlazada, bloqueada si ya hay
  // algún partido finalizado bajo ella (en ese caso solo se puede borrar,
  // issue #490).
  it('issue #489: "Editar" deshabilitado y con aviso si ya hay un partido finalizado', () => {
    renderModal({ competicion: { ...COMPETICION_FMVB, tienePartidoFinalizado: true } })

    expect(screen.getByRole('button', { name: /Editar/i })).toBeDisabled()
    expect(screen.getByText(/solo se puede borrar, no editar/i)).toBeInTheDocument()
  })

  it('issue #489: "Editar" abre el formulario en modo edición con el equipo fijo', async () => {
    const usuario = userEvent.setup()
    renderModal()

    await usuario.click(screen.getByRole('button', { name: /Editar/i }))

    expect(screen.getByText('Editar competición')).toBeInTheDocument()
    expect(screen.getByLabelText('Equipo')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeInTheDocument()
  })

  it('issue #489: guarda la edición y avisa al padre cuando termina bien', async () => {
    const usuario = userEvent.setup()
    const onSincronizado = vi.fn()
    vi.mocked(actualizarCompeticion).mockResolvedValue({ ok: true })
    renderModal({ competicion: COMPETICION_MANUAL, onSincronizado })

    await usuario.click(screen.getByRole('button', { name: /Editar/i }))
    await usuario.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(onSincronizado).toHaveBeenCalled())
    expect(actualizarCompeticion).toHaveBeenCalledWith(
      COMPETICION_MANUAL.id,
      expect.objectContaining({ proveedorId: COMPETICION_MANUAL.proveedorId, categoria: COMPETICION_MANUAL.categoria })
    )
  })

  // Issue #490: borrado de una competición ya enlazada, única vía para
  // corregir el enlace una vez la edición queda bloqueada (#489).
  it('issue #490: "Borrar" pide confirmación antes de borrar', async () => {
    const usuario = userEvent.setup()
    renderModal()

    await usuario.click(screen.getByRole('button', { name: /Borrar/i }))

    expect(screen.getByRole('heading', { name: 'Borrar competición' })).toBeInTheDocument()
    expect(borrarCompeticion).not.toHaveBeenCalled()
  })

  it('issue #490: "Volver" descarta la confirmación sin borrar', async () => {
    const usuario = userEvent.setup()
    renderModal()

    await usuario.click(screen.getByRole('button', { name: /Borrar/i }))
    await usuario.click(screen.getByRole('button', { name: 'Volver' }))

    expect(screen.getByText('Detalle de competición')).toBeInTheDocument()
    expect(borrarCompeticion).not.toHaveBeenCalled()
  })

  it('issue #490: confirmar borra y avisa al padre cuando termina bien', async () => {
    const usuario = userEvent.setup()
    const onBorrado = vi.fn()
    vi.mocked(borrarCompeticion).mockResolvedValue({ ok: true })
    renderModal({ onBorrado })

    await usuario.click(screen.getByRole('button', { name: /Borrar/i }))
    await usuario.click(screen.getByRole('button', { name: 'Borrar competición' }))

    await waitFor(() => expect(onBorrado).toHaveBeenCalled())
    expect(borrarCompeticion).toHaveBeenCalledWith(COMPETICION_FMVB.id)
  })

  it('issue #490: si falla el borrado, muestra el error sin cerrar', async () => {
    const usuario = userEvent.setup()
    const onBorrado = vi.fn()
    vi.mocked(borrarCompeticion).mockResolvedValue({ ok: false, error: 'No se ha podido borrar la competición: la temporada está cerrada' })
    renderModal({ onBorrado })

    await usuario.click(screen.getByRole('button', { name: /Borrar/i }))
    await usuario.click(screen.getByRole('button', { name: 'Borrar competición' }))

    await waitFor(() => expect(screen.getByText(/la temporada está cerrada/)).toBeInTheDocument())
    expect(onBorrado).not.toHaveBeenCalled()
  })
})
