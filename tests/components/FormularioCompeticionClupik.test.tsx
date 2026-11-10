import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioCompeticion from '@/app/admin/temporadas/[id]/FormularioCompeticion'
import type { EquipoOpcion } from '@/lib/partidos/gestionPartidos'
import type { CatalogoOpcion, CompeticionRow, ProveedorOpcion } from '@/lib/temporadas/competicionesDeTemporada'
import { crearCompeticion, actualizarCompeticion } from '@/app/admin/temporadas/competicionesCrudActions'
import { equiposExternosAction } from '@/app/admin/temporadas/competicionesCatalogoActions'
import { esperarSinInfraccionesAxe } from './setup/axe'

// Feature #1063: ADS Sierra (Clupik) se enlaza como una federación —
// competición del catálogo y equipo de la app—, y además se elige nuestro
// equipo dentro del grupo, de la clasificación subida a Storage
// (`equiposExternosAction`, mockeada). La competición queda a 3 sets.

const TEMPORADA_ID = 'temporada-1'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))
vi.mock('@/app/admin/temporadas/competicionesCrudActions', () => ({
  crearCompeticion: vi.fn(),
  actualizarCompeticion: vi.fn(),
  actualizarReglasCompeticion: vi.fn(),
}))
vi.mock('@/app/admin/temporadas/competicionesCatalogoActions', () => ({
  actualizarCatalogoDeProveedor: vi.fn(),
  equiposExternosAction: vi.fn(),
}))

const EQUIPO: EquipoOpcion = { id: 'equipo-1', nombre: 'Cadete A', entrenadorPrincipalId: null }
const PROVEEDOR_CLUPIK: ProveedorOpcion = { id: 'prov-clupik', code: 'clupik-ads-sierra', nombre: 'ADS Sierra', tipo: 'ads', eligeEquipoExterno: true }

const GRUPO_ORO: CatalogoOpcion = {
  proveedorId: PROVEEDOR_CLUPIK.id,
  externalId: 'cadete-femenino/2fase/grupooro',
  temporadaExterna: 'temporada-2025-26',
  categoria: 'cadete',
  genero: 'femenino',
  division: '2ª Fase',
  grupo: 'Grupo Oro',
  tipoCompeticion: null,
}
const EQUIPOS_ORO = [
  { id: '15686520', nombre: 'COLLADO VILLALBA A' },
  { id: '15686531', nombre: 'DRAGONS MORALZARZAL' },
]

const COMPETICION_CLUPIK: CompeticionRow = {
  id: 'comp-1',
  equipoId: EQUIPO.id,
  equipoNombre: EQUIPO.nombre,
  proveedorId: PROVEEDOR_CLUPIK.id,
  proveedorNombre: PROVEEDOR_CLUPIK.nombre,
  proveedorCode: PROVEEDOR_CLUPIK.code,
  proveedorEscudo: null,
  categoria: 'cadete',
  genero: 'femenino',
  division: '2ª Fase',
  grupo: 'Grupo Oro',
  nombre: null,
  tipoCompeticion: null,
  estadoSync: 'sincronizado',
  ultimaSincronizacionEn: null,
  ultimoError: null,
  tienePartidoFinalizado: false,
  externalId: GRUPO_ORO.externalId,
  creadaEn: '2026-11-01T10:00:00.000Z',
  modalidad: 'pista',
  setsPorPartido: 3,
  fechaFin: null,
  terminada: false,
  equipoExterno: '15686520',
  temporadaExterna: GRUPO_ORO.temporadaExterna,
}

function renderFormulario(competicion?: CompeticionRow) {
  return render(
    <FormularioCompeticion
      temporadaId={TEMPORADA_ID}
      equipos={[EQUIPO]}
      proveedores={[PROVEEDOR_CLUPIK]}
      catalogo={[GRUPO_ORO]}
      competicion={competicion}
      onCreado={vi.fn()}
    />
  )
}

async function elegirGrupoOro(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.selectOptions(screen.getByLabelText('Competición del catálogo'), 'temporada-2025-26||cadete-femenino/2fase/grupooro')
}

describe('FormularioCompeticion con ADS Sierra (feature #1063)', () => {
  beforeEach(() => {
    vi.mocked(crearCompeticion).mockReset().mockResolvedValue({ ok: true })
    vi.mocked(actualizarCompeticion).mockReset().mockResolvedValue({ ok: true })
    vi.mocked(equiposExternosAction).mockReset().mockResolvedValue({ ok: true, opciones: EQUIPOS_ORO })
  })

  it('se enlaza con el catálogo, como una federación, sin buscar en toda la federación', () => {
    renderFormulario()

    expect(screen.getByLabelText('Competición del catálogo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Actualizar catálogo/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Buscar en toda la federación/ })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Vuestro equipo en el grupo')).not.toBeInTheDocument()
  })

  it('al elegir el grupo ofrece sus equipos y crea la competición con el nuestro y 3 sets', async () => {
    const usuario = userEvent.setup()
    const { container } = renderFormulario()

    await elegirGrupoOro(usuario)
    const equipo = await screen.findByLabelText('Vuestro equipo en el grupo')
    await waitFor(() => expect(equipo).toBeEnabled())
    expect(equiposExternosAction).toHaveBeenCalledWith(PROVEEDOR_CLUPIK.id, GRUPO_ORO.externalId, GRUPO_ORO.temporadaExterna)
    await esperarSinInfraccionesAxe(container)

    await usuario.selectOptions(equipo, '15686520')
    await usuario.click(screen.getByRole('button', { name: 'Crear competición' }))

    await waitFor(() =>
      expect(crearCompeticion).toHaveBeenCalledWith(
        expect.objectContaining({
          equipoId: EQUIPO.id,
          proveedorId: PROVEEDOR_CLUPIK.id,
          externalId: GRUPO_ORO.externalId,
          temporadaExterna: GRUPO_ORO.temporadaExterna,
          categoria: 'cadete',
          genero: 'femenino',
          division: '2ª Fase',
          grupo: 'Grupo Oro',
          equipoExterno: '15686520',
          setsPorPartido: 3,
        })
      )
    )
  })

  it('no deja crear sin elegir nuestro equipo en el grupo', async () => {
    const usuario = userEvent.setup()
    renderFormulario()

    await elegirGrupoOro(usuario)
    await waitFor(() => expect(screen.getByLabelText('Vuestro equipo en el grupo')).toBeEnabled())
    await usuario.click(screen.getByRole('button', { name: 'Crear competición' }))

    expect(screen.getByText('Elige vuestro equipo en el grupo.')).toBeInTheDocument()
    expect(crearCompeticion).not.toHaveBeenCalled()
  })

  it('si falta la clasificación del grupo, muestra el aviso', async () => {
    vi.mocked(equiposExternosAction).mockResolvedValue({ ok: false, error: 'Falta la página de Clasificación en la carpeta «x» de Clupik.' })
    const usuario = userEvent.setup()
    renderFormulario()

    await elegirGrupoOro(usuario)

    expect(await screen.findByText('Falta la página de Clasificación en la carpeta «x» de Clupik.')).toBeInTheDocument()
  })

  it('una clasificación sin equipos se muestra con un EmptyState', async () => {
    vi.mocked(equiposExternosAction).mockResolvedValue({ ok: true, opciones: [] })
    const usuario = userEvent.setup()
    renderFormulario()

    await elegirGrupoOro(usuario)

    expect(await screen.findByText('Sin equipos en el grupo')).toBeInTheDocument()
  })

  it('en la edición, al volver a elegir el grupo se mantiene nuestro equipo si sigue en él', async () => {
    const usuario = userEvent.setup()
    renderFormulario(COMPETICION_CLUPIK)

    await elegirGrupoOro(usuario)
    await waitFor(() => expect(screen.getByLabelText('Vuestro equipo en el grupo')).toHaveValue('15686520'))
    await usuario.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() =>
      expect(actualizarCompeticion).toHaveBeenCalledWith(COMPETICION_CLUPIK.id, expect.objectContaining({ equipoExterno: '15686520' }))
    )
  })

  it('en la edición, si nuestro equipo ya no está en el grupo, hay que volver a elegirlo', async () => {
    vi.mocked(equiposExternosAction).mockResolvedValue({ ok: true, opciones: [EQUIPOS_ORO[1]] })
    const usuario = userEvent.setup()
    renderFormulario(COMPETICION_CLUPIK)

    await elegirGrupoOro(usuario)
    await waitFor(() => expect(screen.getByLabelText('Vuestro equipo en el grupo')).toHaveValue(''))
    await usuario.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(screen.getByText('Elige vuestro equipo en el grupo.')).toBeInTheDocument()
    expect(actualizarCompeticion).not.toHaveBeenCalled()
  })
})
