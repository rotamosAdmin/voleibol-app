import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioCompeticion from '@/app/admin/temporadas/[id]/FormularioCompeticion'
import type { EquipoOpcion } from '@/lib/partidos/gestionPartidos'
import type { ProveedorOpcion, CatalogoOpcion, CompeticionRow } from '@/lib/temporadas/competicionesDeTemporada'
import { crearCompeticion, actualizarCompeticion } from '@/app/admin/temporadas/competicionesCrudActions'
import { actualizarCatalogoDeProveedor } from '@/app/admin/temporadas/competicionesCatalogoActions'

// Issue #359: alta de competición — proveedor manual (campos en texto libre,
// external_id sintético generado en el servidor) vs proveedor con catálogo
// (selector sobre catalogo_competiciones_proveedor + "Actualizar catálogo").
// Issue #489: mismo componente en modo edición (prop `competicion`) — equipo
// fijo/deshabilitado y `actualizarCompeticion` en vez de `crearCompeticion`.

// Feature #751: «Actualizar catálogo» usa los datos del club de esta temporada.
const TEMPORADA_ID = 'temporada-1'

const router = { refresh: vi.fn(), push: vi.fn() }
vi.mock('next/navigation', () => ({
  useRouter: () => router,
}))

vi.mock('@/app/admin/temporadas/competicionesCrudActions', () => ({
  crearCompeticion: vi.fn(),
  actualizarCompeticion: vi.fn(),
  actualizarReglasCompeticion: vi.fn(),
}))
vi.mock('@/app/admin/temporadas/competicionesCatalogoActions', () => ({
  actualizarCatalogoDeProveedor: vi.fn(),
}))

// Issue #524: ExploradorCatalogoCompleto tiene su propia suite
// (ExploradorCatalogoCompleto.test.tsx) — aquí se mockea como un componente
// simple para probar solo la responsabilidad de FormularioCompeticion:
// mostrarlo/ocultarlo tras el enlace, y aplicar lo que devuelva
// `onEncontrada` a los selects normales.
const ENCONTRADA_MOCK = {
  proveedorId: 'prov-fmvb',
  externalId: 'ext-nueva',
  temporadaExterna: '2025-2026',
  categoria: 'Senior',
  genero: 'Masculino',
  division: '1ª',
  grupo: 'Unico',
  tipoCompeticion: null,
}
vi.mock('@/app/admin/temporadas/[id]/ExploradorCatalogoCompleto', () => ({
  default: ({ onEncontrada, onCancelar }: { onEncontrada: (c: typeof ENCONTRADA_MOCK) => void; onCancelar: () => void }) => (
    <div data-testid="explorador-mock">
      <button type="button" onClick={() => onEncontrada(ENCONTRADA_MOCK)}>
        Simular hallazgo
      </button>
      <button type="button" onClick={onCancelar}>
        Simular cancelar
      </button>
    </div>
  ),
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
  proveedorEscudo: null,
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
  externalId: 'manual-1',
  creadaEn: '2026-09-01T10:00:00.000Z',
  modalidad: 'pista',
  setsPorPartido: 5,
  fechaFin: null,
  terminada: false,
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
    tipoCompeticion: null,
  },
]

// Issue #501: catálogo con tipo de competición — dos entradas de tipos
// distintos ("Federadas"/"Copa CAM") para probar el selector en dos niveles.
const CATALOGO_CON_TIPOS: CatalogoOpcion[] = [
  {
    proveedorId: PROVEEDOR_FMVB.id,
    externalId: 'ext-fed',
    temporadaExterna: '2025-2026',
    categoria: 'Infantil',
    genero: 'Femenino',
    division: 'Primera',
    grupo: '3',
    tipoCompeticion: 'Federadas',
  },
  {
    proveedorId: PROVEEDOR_FMVB.id,
    externalId: 'ext-copa',
    temporadaExterna: '2025-2026',
    categoria: 'Superliga 2',
    genero: 'Masculino',
    division: null,
    grupo: 'P6',
    tipoCompeticion: 'Copa CAM',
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
      <FormularioCompeticion temporadaId={TEMPORADA_ID} equipos={[EQUIPO]} proveedores={[PROVEEDOR_MANUAL]} catalogo={[]} onCreado={onCreado} />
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

  // Feature #764: modalidad, sets por partido y fecha de fin.
  describe('feature #764: modalidad, sets y fecha de fin', () => {
    function renderAlta(onCreado = vi.fn()) {
      return render(
        <FormularioCompeticion temporadaId={TEMPORADA_ID} equipos={[EQUIPO]} proveedores={[PROVEEDOR_MANUAL]} catalogo={[]} onCreado={onCreado} />
      )
    }

    it('por defecto, pista a 5 sets y sin fecha de fin', async () => {
      const usuario = userEvent.setup()
      vi.mocked(crearCompeticion).mockResolvedValue({ ok: true })
      renderAlta()

      await usuario.click(screen.getByRole('button', { name: 'Crear competición' }))

      await waitFor(() =>
        expect(crearCompeticion).toHaveBeenCalledWith(expect.objectContaining({ modalidad: 'pista', setsPorPartido: 5, fechaFin: null }))
      )
    })

    it('en playa solo se ofrecen 3 sets o sin número fijo, y pasa a 3', async () => {
      const usuario = userEvent.setup()
      vi.mocked(crearCompeticion).mockResolvedValue({ ok: true })
      renderAlta()

      await usuario.selectOptions(screen.getByLabelText('Modalidad'), 'playa')

      const sets = screen.getByLabelText('Sets por partido')
      expect(within(sets).getAllByRole('option').map((o) => o.textContent)).toEqual(['A 3 sets', 'Sin número fijo (amistosos)'])
      expect(sets).toHaveDisplayValue('A 3 sets')

      await usuario.click(screen.getByRole('button', { name: 'Crear competición' }))
      await waitFor(() => expect(crearCompeticion).toHaveBeenCalledWith(expect.objectContaining({ modalidad: 'playa', setsPorPartido: 3 })))
    })

    it('al volver a pista vuelve a 5 sets; «sin número fijo» se mantiene', async () => {
      const usuario = userEvent.setup()
      renderAlta()
      const modalidad = screen.getByLabelText('Modalidad')
      const sets = screen.getByLabelText('Sets por partido')

      await usuario.selectOptions(modalidad, 'playa')
      await usuario.selectOptions(modalidad, 'pista')
      expect(sets).toHaveDisplayValue('A 5 sets')

      await usuario.selectOptions(sets, 'Sin número fijo (amistosos)')
      await usuario.selectOptions(modalidad, 'playa')
      expect(sets).toHaveDisplayValue('Sin número fijo (amistosos)')
    })

    it('envía la fecha de fin y «sin número fijo» como null', async () => {
      const usuario = userEvent.setup()
      vi.mocked(crearCompeticion).mockResolvedValue({ ok: true })
      renderAlta()

      await usuario.selectOptions(screen.getByLabelText('Sets por partido'), 'Sin número fijo (amistosos)')
      fireEvent.change(screen.getByLabelText('Fecha de fin'), { target: { value: '2027-05-31' } })
      await usuario.click(screen.getByRole('button', { name: 'Crear competición' }))

      await waitFor(() =>
        expect(crearCompeticion).toHaveBeenCalledWith(expect.objectContaining({ setsPorPartido: null, fechaFin: '2027-05-31' }))
      )
    })

    it('en edición precarga modalidad, sets y fecha de fin', () => {
      render(
        <FormularioCompeticion
          temporadaId={TEMPORADA_ID}
          equipos={[EQUIPO]}
          proveedores={[PROVEEDOR_MANUAL]}
          catalogo={[]}
          competicion={{ ...COMPETICION_MANUAL, modalidad: 'playa', setsPorPartido: 3, fechaFin: '2027-05-31' }}
          onCreado={vi.fn()}
        />
      )

      expect(screen.getByLabelText('Modalidad')).toHaveDisplayValue('Voleibol playa')
      expect(screen.getByLabelText('Sets por partido')).toHaveDisplayValue('A 3 sets')
      expect(screen.getByLabelText('Fecha de fin')).toHaveValue('2027-05-31')
    })
  })

  it('proveedor con catálogo: exige seleccionar una competición antes de crear', async () => {
    const usuario = userEvent.setup()
    render(
      <FormularioCompeticion temporadaId={TEMPORADA_ID} equipos={[EQUIPO]} proveedores={[PROVEEDOR_FMVB]} catalogo={[]} onCreado={vi.fn()} />
    )

    await usuario.click(screen.getByRole('button', { name: 'Crear competición' }))

    expect(screen.getByText(/Selecciona una competición del catálogo/i)).toBeInTheDocument()
    expect(crearCompeticion).not.toHaveBeenCalled()
  })

  it('proveedor con catálogo: al elegir una entrada, envía sus datos', async () => {
    const usuario = userEvent.setup()
    const onCreado = vi.fn()
    render(
      <FormularioCompeticion temporadaId={TEMPORADA_ID} equipos={[EQUIPO]} proveedores={[PROVEEDOR_FMVB]} catalogo={CATALOGO} onCreado={onCreado} />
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
      <FormularioCompeticion temporadaId={TEMPORADA_ID} equipos={[EQUIPO]} proveedores={[PROVEEDOR_FMVB]} catalogo={[]} onCreado={vi.fn()} />
    )

    await usuario.click(screen.getByRole('button', { name: /Actualizar catálogo/i }))

    await waitFor(() => expect(actualizarCatalogoDeProveedor).toHaveBeenCalledWith(PROVEEDOR_FMVB.id, TEMPORADA_ID))
    await waitFor(() => expect(router.refresh).toHaveBeenCalled())
  })

  // Issue #489: edición de una competición ya enlazada — equipo fijo,
  // resto de campos precargados, `actualizarCompeticion` en vez de
  // `crearCompeticion`.
  it('modo edición: precarga los campos y deshabilita el equipo', () => {
    render(
      <FormularioCompeticion
        temporadaId={TEMPORADA_ID}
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
        temporadaId={TEMPORADA_ID}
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
        temporadaId={TEMPORADA_ID}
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

  // Issue #501: cuando el catálogo del proveedor distingue tipo de
  // competición, hay que elegir el tipo antes de poder elegir competición
  // (que solo lista las del tipo elegido).
  describe('proveedor con catálogo que distingue tipo de competición (issue #501)', () => {
    it('exige elegir el tipo antes de poder elegir competición', async () => {
      render(
        <FormularioCompeticion temporadaId={TEMPORADA_ID} equipos={[EQUIPO]} proveedores={[PROVEEDOR_FMVB]} catalogo={CATALOGO_CON_TIPOS} onCreado={vi.fn()} />
      )

      const selectCatalogo = screen.getByLabelText('Competición del catálogo')
      expect(selectCatalogo).toBeDisabled()
      expect(within(selectCatalogo).queryByRole('option', { name: /P6/i })).not.toBeInTheDocument()
    })

    // Issue #513: la etiqueta de cada opción del catálogo antepone el tipo,
    // para que siga siendo identificable aunque se mire fuera del propio
    // desplegable de tipo (p. ej. al revisar antes de confirmar).
    it('cada opción del catálogo antepone el tipo de competición a su etiqueta', async () => {
      const usuario = userEvent.setup()
      render(
        <FormularioCompeticion temporadaId={TEMPORADA_ID} equipos={[EQUIPO]} proveedores={[PROVEEDOR_FMVB]} catalogo={CATALOGO_CON_TIPOS} onCreado={vi.fn()} />
      )

      await usuario.selectOptions(screen.getByLabelText('Tipo de competición'), 'Copa CAM')
      const selectCatalogo = screen.getByLabelText('Competición del catálogo')
      expect(within(selectCatalogo).getByRole('option', { name: 'Copa CAM · Superliga 2 · Masculino · P6' })).toBeInTheDocument()
    })

    it('al elegir el tipo, filtra la competición a las de ese tipo y envía el tipo elegido', async () => {
      const usuario = userEvent.setup()
      const onCreado = vi.fn()
      render(
        <FormularioCompeticion temporadaId={TEMPORADA_ID} equipos={[EQUIPO]} proveedores={[PROVEEDOR_FMVB]} catalogo={CATALOGO_CON_TIPOS} onCreado={onCreado} />
      )

      await usuario.selectOptions(screen.getByLabelText('Tipo de competición'), 'Copa CAM')
      const selectCatalogo = screen.getByLabelText('Competición del catálogo')
      expect(selectCatalogo).not.toBeDisabled()
      expect(within(selectCatalogo).queryByRole('option', { name: /Infantil/i })).not.toBeInTheDocument()

      await usuario.selectOptions(screen.getByLabelText('Competición del catálogo'), '2025-2026||ext-copa')
      vi.mocked(crearCompeticion).mockResolvedValue({ ok: true })
      await usuario.click(screen.getByRole('button', { name: 'Crear competición' }))

      await waitFor(() => expect(onCreado).toHaveBeenCalled())
      expect(crearCompeticion).toHaveBeenCalledWith(expect.objectContaining({ externalId: 'ext-copa', tipoCompeticion: 'Copa CAM' }))
    })

    it('exige seleccionar el tipo si aún no se ha elegido', async () => {
      const usuario = userEvent.setup()
      render(
        <FormularioCompeticion temporadaId={TEMPORADA_ID} equipos={[EQUIPO]} proveedores={[PROVEEDOR_FMVB]} catalogo={CATALOGO_CON_TIPOS} onCreado={vi.fn()} />
      )

      await usuario.click(screen.getByRole('button', { name: 'Crear competición' }))

      expect(screen.getByText(/Selecciona el tipo de competición/i)).toBeInTheDocument()
      expect(crearCompeticion).not.toHaveBeenCalled()
    })
  })

  // Issue #524: vía de escape cuando "Actualizar catálogo" no trae una
  // competición que el club sí tiene de verdad — explorar el catálogo
  // completo de la federación (ExploradorCatalogoCompleto, mockeado arriba;
  // su propia lógica en cascada se prueba en ExploradorCatalogoCompleto.test.tsx).
  describe('explorar el catálogo completo de la federación (issue #524)', () => {
    it('el explorador está oculto hasta pulsar el enlace', () => {
      render(<FormularioCompeticion temporadaId={TEMPORADA_ID} equipos={[EQUIPO]} proveedores={[PROVEEDOR_FMVB]} catalogo={CATALOGO} onCreado={vi.fn()} />)

      expect(screen.queryByTestId('explorador-mock')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Buscar en toda la federación/i })).toBeInTheDocument()
    })

    it('al encontrar una competición, la preselecciona (en cuanto el catálogo refrescado la trae) y colapsa el explorador', async () => {
      const usuario = userEvent.setup()
      const { rerender } = render(
        <FormularioCompeticion temporadaId={TEMPORADA_ID} equipos={[EQUIPO]} proveedores={[PROVEEDOR_FMVB]} catalogo={CATALOGO} onCreado={vi.fn()} />
      )

      await usuario.click(screen.getByRole('button', { name: /Buscar en toda la federación/i }))
      expect(screen.getByTestId('explorador-mock')).toBeInTheDocument()

      await usuario.click(screen.getByRole('button', { name: 'Simular hallazgo' }))

      await waitFor(() => expect(router.refresh).toHaveBeenCalled())
      // El explorador se colapsa de inmediato, sin esperar al refresco.
      expect(screen.queryByTestId('explorador-mock')).not.toBeInTheDocument()

      // router.refresh() en la app real recarga `catalogo` desde el servidor
      // (ya con la fila añadida por ExploradorCatalogoCompleto vía
      // buscarCompeticionPorIdAction) — aquí se simula ese re-render con el
      // prop actualizado.
      rerender(
        <FormularioCompeticion
        temporadaId={TEMPORADA_ID}
          equipos={[EQUIPO]}
          proveedores={[PROVEEDOR_FMVB]}
          catalogo={[...CATALOGO, ENCONTRADA_MOCK]}
          onCreado={vi.fn()}
        />
      )
      expect(screen.getByLabelText('Competición del catálogo')).toHaveValue('2025-2026||ext-nueva')
    })

    it('al cancelar, oculta el explorador sin tocar el desplegable normal', async () => {
      const usuario = userEvent.setup()
      render(<FormularioCompeticion temporadaId={TEMPORADA_ID} equipos={[EQUIPO]} proveedores={[PROVEEDOR_FMVB]} catalogo={CATALOGO} onCreado={vi.fn()} />)

      await usuario.click(screen.getByRole('button', { name: /Buscar en toda la federación/i }))
      await usuario.click(screen.getByRole('button', { name: 'Simular cancelar' }))

      expect(screen.queryByTestId('explorador-mock')).not.toBeInTheDocument()
      expect(screen.getByLabelText('Competición del catálogo')).toHaveValue('')
      expect(router.refresh).not.toHaveBeenCalled()
    })
  })
})
