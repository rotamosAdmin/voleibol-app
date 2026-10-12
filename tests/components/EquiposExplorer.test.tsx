import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import EquiposExplorer from '@/app/admin/temporadas/[id]/equipos/EquiposExplorer'
import { borrarEquipo } from '@/app/admin/temporadas/[id]/equipos/actions'
import type { EquipoTemporada } from '@/lib/temporadas/equiposDeTemporada'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh }),
}))

vi.mock('@/app/admin/temporadas/[id]/equipos/actions', () => ({
  crearEquipo: vi.fn(),
  actualizarEquipo: vi.fn(),
  borrarEquipo: vi.fn(),
}))

const ABIERTA = { id: 't1', nombre: 'Temporada 2025/2026', cerrada: false }
const SIN_FILTROS = { tipoLiga: '', categoria: '', genero: '', competicion: '' as const }

const EQUIPOS: EquipoTemporada[] = [
  {
    id: 'e1',
    nombre: 'Infantil femenino A',
    tipoLiga: 'federado',
    categoria: 'infantil',
    genero: 'femenino',
    entrenadorPrincipalId: 'u1',
    entrenadorPrincipal: 'Marta Ruiz',
    entrenadorSecundario: 'Pedro Gómez',
    competiciones: [{ id: 'c1', etiqueta: 'Federadas · Infantil Femenino' }],
  },
  {
    id: 'e2',
    nombre: 'Cadete masculino',
    tipoLiga: null,
    categoria: 'cadete',
    genero: 'masculino',
    entrenadorPrincipalId: null,
    entrenadorPrincipal: null,
    entrenadorSecundario: null,
    competiciones: [],
  },
]

/** Solo la tabla de escritorio: `DataTable` monta también las tarjetas móviles. */
function tabla() {
  return screen.getByRole('table')
}

describe('EquiposExplorer (feature #753)', () => {
  beforeEach(() => {
    refresh.mockClear()
    vi.mocked(borrarEquipo).mockReset()
  })

  it('muestra entrenadores, competición (enlazada) o «Sin competición» y «Faltan datos» si falta clasificar', () => {
    render(<EquiposExplorer temporada={ABIERTA} equipos={EQUIPOS} filtrosIniciales={SIN_FILTROS} abrirAlta={false} />)

    const t = tabla()
    expect(within(t).getByText('Marta Ruiz · 2º: Pedro Gómez')).toBeInTheDocument()
    expect(within(t).getByText('Sin entrenador principal')).toBeInTheDocument()
    expect(within(t).getByRole('link', { name: 'Federadas · Infantil Femenino' })).toHaveAttribute('href', '/admin/temporadas/t1/competiciones?equipo=e1')
    expect(within(t).getByText('Sin competición')).toBeInTheDocument()
    expect(within(t).getByText('Faltan datos por rellenar')).toBeInTheDocument()
  })

  it('el filtro «sin competición» de la URL deja solo los equipos sin competición', () => {
    render(<EquiposExplorer temporada={ABIERTA} equipos={EQUIPOS} filtrosIniciales={{ ...SIN_FILTROS, competicion: 'sin' }} abrirAlta={false} />)

    expect(within(tabla()).getByText('Cadete masculino')).toBeInTheDocument()
    expect(within(tabla()).queryByText('Infantil femenino A')).not.toBeInTheDocument()
    expect(screen.getByText('1 resultados')).toBeInTheDocument()
  })

  it('busca por nombre', async () => {
    const usuario = userEvent.setup()
    render(<EquiposExplorer temporada={ABIERTA} equipos={EQUIPOS} filtrosIniciales={SIN_FILTROS} abrirAlta={false} />)

    await usuario.type(screen.getByPlaceholderText('Buscar equipo…'), 'infantil')

    expect(within(tabla()).queryByText('Cadete masculino')).not.toBeInTheDocument()
    expect(within(tabla()).getByText('Infantil femenino A')).toBeInTheDocument()
  })

  it('«Nuevo equipo» abre el alta; con `abrirAlta` llega ya abierta', async () => {
    const usuario = userEvent.setup()
    const { unmount } = render(<EquiposExplorer temporada={ABIERTA} equipos={EQUIPOS} filtrosIniciales={SIN_FILTROS} abrirAlta={false} />)
    await usuario.click(screen.getByRole('button', { name: '+ Nuevo equipo' }))
    expect(screen.getByRole('button', { name: 'Crear equipo' })).toBeInTheDocument()
    unmount()

    render(<EquiposExplorer temporada={ABIERTA} equipos={EQUIPOS} filtrosIniciales={SIN_FILTROS} abrirAlta />)
    expect(screen.getByRole('button', { name: 'Crear equipo' })).toBeInTheDocument()
  })

  it('Editar abre el formulario con los datos del equipo', async () => {
    const usuario = userEvent.setup()
    render(<EquiposExplorer temporada={ABIERTA} equipos={EQUIPOS} filtrosIniciales={SIN_FILTROS} abrirAlta={false} />)

    await usuario.click(within(tabla()).getByRole('button', { name: 'Editar Infantil femenino A' }))

    expect(screen.getByLabelText('Nombre del equipo')).toHaveValue('Infantil femenino A')
  })

  it('Borrar pide confirmación, llama a borrarEquipo y refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(borrarEquipo).mockResolvedValue({ ok: true })
    render(<EquiposExplorer temporada={ABIERTA} equipos={EQUIPOS} filtrosIniciales={SIN_FILTROS} abrirAlta={false} />)

    await usuario.click(within(tabla()).getByRole('button', { name: 'Borrar Cadete masculino' }))
    expect(borrarEquipo).not.toHaveBeenCalled()
    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(borrarEquipo).toHaveBeenCalledWith('e2', 'Cadete masculino')
    expect(refresh).toHaveBeenCalled()
  })

  it('si el borrado falla, muestra el error y no refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(borrarEquipo).mockResolvedValue({ ok: false, error: 'No se puede borrar «Cadete masculino»: tiene datos asociados.' })
    render(<EquiposExplorer temporada={ABIERTA} equipos={EQUIPOS} filtrosIniciales={SIN_FILTROS} abrirAlta={false} />)

    await usuario.click(within(tabla()).getByRole('button', { name: 'Borrar Cadete masculino' }))
    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(await screen.findByText('No se puede borrar «Cadete masculino»: tiene datos asociados.')).toBeInTheDocument()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('en una temporada cerrada no hay alta, edición ni borrado', () => {
    render(
      <EquiposExplorer temporada={{ ...ABIERTA, cerrada: true }} equipos={EQUIPOS} filtrosIniciales={SIN_FILTROS} abrirAlta />
    )

    expect(screen.queryByRole('button', { name: /Nuevo equipo/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Crear equipo' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Editar / })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Borrar / })).not.toBeInTheDocument()
  })

  it('vuelve a la temporada desde el enlace superior', () => {
    render(<EquiposExplorer temporada={ABIERTA} equipos={EQUIPOS} filtrosIniciales={SIN_FILTROS} abrirAlta={false} />)

    expect(screen.getByRole('link', { name: 'Temporada 2025/2026' })).toHaveAttribute('href', '/admin/temporadas/t1')
  })
})
