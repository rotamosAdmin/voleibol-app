import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ModalCompeticion from '@/app/admin/temporadas/[id]/ModalCompeticion'
import type { CompeticionRow, ProveedorOpcion } from '@/lib/temporadas/competicionesDeTemporada'
import type { FilaClasificacion } from '@/lib/competiciones/obtenerClasificaciones'
import type { EquipoOpcion } from '@/lib/partidos/gestionPartidos'
import { sincronizarCompeticionAction, obtenerClasificacionCompeticionAction } from '@/app/admin/temporadas/competicionesSincronizacionActions'
import { actualizarCompeticion, actualizarReglasCompeticion, borrarCompeticion } from '@/app/admin/temporadas/competicionesCrudActions'

// DataTable (Clasificación) llama a useRouter() incondicionalmente aunque no
// se use `filaHref` aquí.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))

vi.mock('@/app/admin/temporadas/competicionesSincronizacionActions', () => ({
  sincronizarCompeticionAction: vi.fn(),
  obtenerClasificacionCompeticionAction: vi.fn(),
}))
vi.mock('@/app/admin/temporadas/competicionesCrudActions', () => ({
  actualizarCompeticion: vi.fn(),
  actualizarReglasCompeticion: vi.fn(),
  borrarCompeticion: vi.fn(),
}))
vi.mock('@/app/admin/temporadas/competicionesCatalogoActions', () => ({
  actualizarCatalogoDeProveedor: vi.fn(),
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
  proveedorEscudo: '/organizadores/fmvb.png',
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
  externalId: 'fmvb-1',
  creadaEn: '2026-09-01T10:00:00.000Z',
  modalidad: 'pista',
  setsPorPartido: 5,
  fechaFin: null,
  terminada: false,
}

const COMPETICION_MANUAL: CompeticionRow = {
  ...COMPETICION_FMVB,
  id: 'comp-2',
  proveedorId: 'prov-manual',
  proveedorNombre: 'Manual',
  proveedorCode: 'manual',
  proveedorEscudo: null,
  estadoSync: 'pendiente',
  ultimoError: null,
}

const CLASIFICACION: FilaClasificacion[] = [
  { equipoNombre: 'Rival FC', equipoId: null, posicion: 1, puntos: 10, partidosJugados: 5, partidosGanados: 5, partidosPerdidos: 0, clubIdExterno: null, proveedorCode: null },
]

// Feature #754: una competición con dos equipos del club (mismo organizador y external_id).
const COMPETICION_FMVB_B: CompeticionRow = {
  ...COMPETICION_FMVB,
  id: 'comp-3',
  equipoId: 'equipo-2',
  equipoNombre: 'Infantil B',
  estadoSync: 'sincronizado',
  ultimoError: null,
}

function renderModal(props: Partial<React.ComponentProps<typeof ModalCompeticion>> = {}) {
  return render(
    <ModalCompeticion
      temporadaId="temporada-1"
      competiciones={[COMPETICION_FMVB]}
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
    vi.mocked(obtenerClasificacionCompeticionAction).mockReset()
    vi.mocked(obtenerClasificacionCompeticionAction).mockResolvedValue({ ok: true, filas: [] })
    vi.mocked(sincronizarCompeticionAction).mockReset()
    vi.mocked(actualizarCompeticion).mockReset()
    vi.mocked(borrarCompeticion).mockReset()
  })

  it('muestra el último error de sincronización', () => {
    renderModal()

    expect(screen.getByRole('alert')).toHaveTextContent('La API no respondió')
  })

  it('sin clasificación, muestra el estado vacío', async () => {
    renderModal()

    expect(await screen.findByText('Sin clasificación')).toBeInTheDocument()
    expect(obtenerClasificacionCompeticionAction).toHaveBeenCalledWith(COMPETICION_FMVB.id)
  })

  it('con clasificación, la muestra en la tabla', async () => {
    vi.mocked(obtenerClasificacionCompeticionAction).mockResolvedValue({ ok: true, filas: CLASIFICACION })
    renderModal()

    expect(await screen.findByText('Rival FC')).toBeInTheDocument()
    expect(screen.getByText('10')).toBeInTheDocument()
  })

  it('feature #754: si no se puede cargar la clasificación, lo dice', async () => {
    vi.mocked(obtenerClasificacionCompeticionAction).mockResolvedValue({ ok: false, error: 'No se ha podido cargar la clasificación.' })
    renderModal()

    expect(await screen.findByText('No se ha podido cargar la clasificación.')).toBeInTheDocument()
  })

  it('feature #754: quita las URLs del último error', () => {
    renderModal({ competiciones: [{ ...COMPETICION_FMVB, ultimoError: 'HTTP 500 en https://api.example.org/x?token=abc' }] })

    expect(screen.getByRole('alert')).toHaveTextContent('HTTP 500 en el organizador')
    expect(screen.getByRole('alert')).not.toHaveTextContent('token')
  })

  it('feature #754: con varios equipos, el selector elige a cuál se aplican las acciones y su clasificación', async () => {
    const usuario = userEvent.setup()
    vi.mocked(sincronizarCompeticionAction).mockResolvedValue({ ok: true })
    renderModal({ competiciones: [COMPETICION_FMVB, COMPETICION_FMVB_B], inicialId: COMPETICION_FMVB_B.id })

    const selector = screen.getByLabelText('Equipo') as HTMLSelectElement
    expect(selector.value).toBe(COMPETICION_FMVB_B.id)
    await waitFor(() => expect(obtenerClasificacionCompeticionAction).toHaveBeenCalledWith(COMPETICION_FMVB_B.id))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await usuario.selectOptions(selector, COMPETICION_FMVB.id)
    await waitFor(() => expect(obtenerClasificacionCompeticionAction).toHaveBeenCalledWith(COMPETICION_FMVB.id))
    expect(screen.getByRole('alert')).toHaveTextContent('La API no respondió')

    await usuario.click(screen.getByRole('button', { name: /Sincronizar ahora/i }))
    expect(sincronizarCompeticionAction).toHaveBeenCalledWith(COMPETICION_FMVB.id)
  })

  it('oculta "Sincronizar ahora" para proveedor manual', () => {
    renderModal({ competiciones: [COMPETICION_MANUAL] })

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

  // Issue #489: con algún partido finalizado el enlace no se puede editar;
  // feature #764: «Editar» abre solo modalidad, sets y fecha de fin.
  it('feature #764: con un partido finalizado, "Editar" abre solo modalidad, sets y fecha de fin', async () => {
    const usuario = userEvent.setup()
    const onSincronizado = vi.fn()
    vi.mocked(actualizarReglasCompeticion).mockResolvedValue({ ok: true })
    renderModal({ competiciones: [{ ...COMPETICION_FMVB, tienePartidoFinalizado: true }], onSincronizado })

    await usuario.click(screen.getByRole('button', { name: /Editar/i }))

    expect(screen.queryByLabelText('Proveedor')).not.toBeInTheDocument()
    expect(screen.getByText(/el enlace con el organizador no se puede cambiar/i)).toBeInTheDocument()
    await usuario.selectOptions(screen.getByLabelText('Sets por partido'), 'A 3 sets')
    await usuario.type(screen.getByLabelText('Fecha de fin'), '2027-05-31')
    await usuario.click(screen.getByRole('button', { name: /Guardar cambios/i }))

    await waitFor(() =>
      expect(actualizarReglasCompeticion).toHaveBeenCalledWith(COMPETICION_FMVB.id, {
        modalidad: 'pista',
        setsPorPartido: 3,
        fechaFin: '2027-05-31',
      })
    )
    expect(actualizarCompeticion).not.toHaveBeenCalled()
    expect(onSincronizado).toHaveBeenCalled()
  })

  it('feature #764: muestra modalidad, sets y fecha de fin', () => {
    renderModal({ competiciones: [{ ...COMPETICION_FMVB, modalidad: 'playa', setsPorPartido: 3, fechaFin: '2027-05-31' }] })

    expect(screen.getByText('Voleibol playa · A 3 sets')).toBeInTheDocument()
    expect(screen.getByText('31/05/2027')).toBeInTheDocument()
  })

  it('feature #764: una competición terminada se marca y no ofrece "Sincronizar ahora"', () => {
    renderModal({ competiciones: [{ ...COMPETICION_FMVB, fechaFin: '2026-05-31', terminada: true }] })

    expect(screen.getByText('Terminada')).toBeInTheDocument()
    expect(screen.getByText('31/05/2026 · ya no se sincroniza')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Sincronizar ahora/i })).not.toBeInTheDocument()
  })

  it('feature #764: con inicialBorrado abre la confirmación de borrado y «Cancelar» cierra', async () => {
    const usuario = userEvent.setup()
    const onCerrar = vi.fn()
    renderModal({ inicialBorrado: true, onCerrar })

    expect(screen.getByRole('button', { name: 'Borrar competición' })).toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onCerrar).toHaveBeenCalled()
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
    renderModal({ competiciones: [COMPETICION_MANUAL], onSincronizado })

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

    expect(screen.getByRole('dialog', { name: 'Detalle de competición' })).toBeInTheDocument()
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
