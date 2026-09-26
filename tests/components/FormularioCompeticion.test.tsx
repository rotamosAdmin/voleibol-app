import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioCompeticion from '@/app/admin/temporadas/[id]/FormularioCompeticion'
import type { EquipoOpcion } from '@/app/admin/temporadas/[id]/PartidosDeTemporada'
import type { ProveedorOpcion, CatalogoOpcion, CompeticionRow } from '@/app/admin/temporadas/[id]/CompeticionesDeTemporada'
import { crearCompeticion, actualizarCompeticion, actualizarCatalogoDeProveedor } from '@/app/admin/temporadas/competicionesActions'

// Issue #359: alta de competición — proveedor manual (campos en texto libre,
// external_id sintético generado en el servidor) vs proveedor con catálogo
// (selector sobre catalogo_competiciones_proveedor + "Actualizar catálogo").
// Issue #489: mismo componente en modo edición (prop `competicion`) — equipo
// fijo/deshabilitado y `actualizarCompeticion` en vez de `crearCompeticion`.

const router = { refresh: vi.fn(), push: vi.fn() }
vi.mock('next/navigation', () => ({
  useRouter: () => router,
}))

vi.mock('@/app/admin/temporadas/competicionesActions', () => ({
  crearCompeticion: vi.fn(),
  actualizarCompeticion: vi.fn(),
  actualizarCatalogoDeProveedor: vi.fn(),
}))

const EQUIPO: EquipoOpcion = { id: 'equipo-1', nombre: 'Infantil A', entrenadorPrincipalId: null }
const PROVEEDOR_MANUAL: ProveedorOpcion = { id: 'prov-manual', code: 'manual', nombre: 'Manual', tipo: 'manual' }
const PROVEEDOR_FMVB: ProveedorOpcion = { id: 'prov-fmvb', code: 'fmvb', nombre: 'FMVB', tipo: 'federacion' }

const COMPETICION_MANUAL: CompeticionRow = {
  id: 'comp-1',
  equipoId: EQUIPO.id,
  equipoNombre: EQUIPO.nombre,
  proveedorId: PROVEEDOR_MANUAL.id,
  proveedorNombre: PROVEEDOR_MANUAL.nombre,
  proveedorCode: PROVEEDOR_MANUAL.code,
  categoria: 'Infantil',
  genero: 'Femenino',
  division: null,
  grupo: null,
  nombre: 'Liga Manual',
  estadoSync: 'pendiente',
  ultimaSincronizacionEn: null,
  ultimoError: null,
  tienePartidoFinalizado: false,
}

const CATALOGO: CatalogoOpcion[] = [
  {
    proveedorId: PROVEEDOR_FMVB.id,
    externalId: 'ext-1',
    temporadaExterna: '2025-2026',
    categoria: 'Infantil',
    genero: 'Femenino',
    division: 'Primera',
    grupo: '3',
  },
]

describe('FormularioCompeticion (issue #359)', () => {
  beforeEach(() => {
    vi.mocked(crearCompeticion).mockReset()
    vi.mocked(actualizarCompeticion).mockReset()
    vi.mocked(actualizarCatalogoDeProveedor).mockReset()
    router.refresh.mockReset()
  })

  it('proveedor manual: envía los campos de texto libre y sin external_id', async () => {
    const usuario = userEvent.setup()
    const onCreado = vi.fn()
    render(
      <FormularioCompeticion equipos={[EQUIPO]} proveedores={[PROVEEDOR_MANUAL]} catalogo={[]} onCreado={onCreado} />
    )

    fireEvent.change(screen.getByLabelText('Categoría'), { target: { value: 'Infantil' } })
    fireEvent.change(screen.getByLabelText('Género'), { target: { value: 'Femenino' } })

    vi.mocked(crearCompeticion).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Crear competición' }))

    await waitFor(() => expect(onCreado).toHaveBeenCalled())
    expect(crearCompeticion).toHaveBeenCalledWith(
      expect.objectContaining({
        equipoId: EQUIPO.id,
        proveedorId: PROVEEDOR_MANUAL.id,
        externalId: null,
        categoria: 'Infantil',
        genero: 'Femenino',
      })
    )
  })

  it('proveedor con catálogo: exige seleccionar una competición antes de crear', async () => {
    const usuario = userEvent.setup()
    render(
      <FormularioCompeticion equipos={[EQUIPO]} proveedores={[PROVEEDOR_FMVB]} catalogo={[]} onCreado={vi.fn()} />
    )

    await usuario.click(screen.getByRole('button', { name: 'Crear competición' }))

    expect(screen.getByText(/Selecciona una competición del catálogo/i)).toBeInTheDocument()
    expect(crearCompeticion).not.toHaveBeenCalled()
  })

  it('proveedor con catálogo: al elegir una entrada, envía sus datos', async () => {
    const usuario = userEvent.setup()
    const onCreado = vi.fn()
    render(
      <FormularioCompeticion equipos={[EQUIPO]} proveedores={[PROVEEDOR_FMVB]} catalogo={CATALOGO} onCreado={onCreado} />
    )

    await usuario.selectOptions(screen.getByLabelText('Competición del catálogo'), '2025-2026||ext-1')
    vi.mocked(crearCompeticion).mockResolvedValue({ ok: true })

    await usuario.click(screen.getByRole('button', { name: 'Crear competición' }))

    await waitFor(() => expect(onCreado).toHaveBeenCalled())
    expect(crearCompeticion).toHaveBeenCalledWith(
      expect.objectContaining({
        externalId: 'ext-1',
        temporadaExterna: '2025-2026',
        categoria: 'Infantil',
        genero: 'Femenino',
        division: 'Primera',
        grupo: '3',
      })
    )
  })

  it('proveedor con catálogo: "Actualizar catálogo" llama a la action y refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarCatalogoDeProveedor).mockResolvedValue({ ok: true })
    render(
      <FormularioCompeticion equipos={[EQUIPO]} proveedores={[PROVEEDOR_FMVB]} catalogo={[]} onCreado={vi.fn()} />
    )

    await usuario.click(screen.getByRole('button', { name: /Actualizar catálogo/i }))

    await waitFor(() => expect(actualizarCatalogoDeProveedor).toHaveBeenCalledWith(PROVEEDOR_FMVB.id))
    await waitFor(() => expect(router.refresh).toHaveBeenCalled())
  })

  // Issue #489: edición de una competición ya enlazada — equipo fijo,
  // resto de campos precargados, `actualizarCompeticion` en vez de
  // `crearCompeticion`.
  it('modo edición: precarga los campos y deshabilita el equipo', () => {
    render(
      <FormularioCompeticion
        equipos={[EQUIPO]}
        proveedores={[PROVEEDOR_MANUAL]}
        catalogo={[]}
        competicion={COMPETICION_MANUAL}
        onCreado={vi.fn()}
      />
    )

    expect(screen.getByLabelText('Equipo')).toBeDisabled()
    expect(screen.getByLabelText('Categoría')).toHaveValue('Infantil')
    expect(screen.getByLabelText('Nombre')).toHaveValue('Liga Manual')
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeInTheDocument()
  })

  it('modo edición: guarda con actualizarCompeticion, no con crearCompeticion', async () => {
    const usuario = userEvent.setup()
    const onGuardado = vi.fn()
    vi.mocked(actualizarCompeticion).mockResolvedValue({ ok: true })
    render(
      <FormularioCompeticion
        equipos={[EQUIPO]}
        proveedores={[PROVEEDOR_MANUAL]}
        catalogo={[]}
        competicion={COMPETICION_MANUAL}
        onCreado={onGuardado}
      />
    )

    fireEvent.change(screen.getByLabelText('Categoría'), { target: { value: 'Cadete' } })

    await usuario.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(onGuardado).toHaveBeenCalled())
    expect(actualizarCompeticion).toHaveBeenCalledWith(
      COMPETICION_MANUAL.id,
      expect.objectContaining({ categoria: 'Cadete', equipoId: EQUIPO.id })
    )
    expect(crearCompeticion).not.toHaveBeenCalled()
  })

  it('modo edición con proveedor de catálogo: no preselecciona ninguna entrada, obliga a reelegir', async () => {
    const usuario = userEvent.setup()
    render(
      <FormularioCompeticion
        equipos={[EQUIPO]}
        proveedores={[PROVEEDOR_FMVB]}
        catalogo={CATALOGO}
        competicion={{ ...COMPETICION_MANUAL, proveedorId: PROVEEDOR_FMVB.id, proveedorCode: PROVEEDOR_FMVB.code }}
        onCreado={vi.fn()}
      />
    )

    expect(screen.getByLabelText('Competición del catálogo')).toHaveValue('')

    await usuario.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(screen.getByText(/Selecciona una competición del catálogo/i)).toBeInTheDocument()
    expect(actualizarCompeticion).not.toHaveBeenCalled()
  })
})
