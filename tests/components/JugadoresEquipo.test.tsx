import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import JugadoresEquipo from '@/app/admin/temporadas/[id]/equipos/[equipoId]/JugadoresEquipo'
import { añadirJugadorAEquipo, darDeBajaJugador, guardarDorsalYPosicionesJugador } from '@/app/admin/temporadas/[id]/equipos/[equipoId]/actions'

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/admin/temporadas/[id]/equipos/[equipoId]/actions', () => ({
  añadirJugadorAEquipo: vi.fn(),
  darDeBajaJugador: vi.fn(),
  guardarDorsalYPosicionesJugador: vi.fn(),
}))

const JUGADORES = [
  {
    id: 'ej-1',
    personaId: 'per-1',
    nombre: 'Ana López',
    fechaAlta: '2026-09-01',
    fechaBaja: null,
    dorsalCamiseta: 7,
    posiciones: [{ posicion: 'central', esPrincipal: true }],
  },
  {
    id: 'ej-2',
    personaId: 'per-2',
    nombre: 'Bea Ruiz',
    fechaAlta: '2025-09-01',
    fechaBaja: '2026-06-30',
    dorsalCamiseta: null,
    posiciones: [],
  },
]

const DISPONIBLES = [{ id: 'per-3', nombre: 'Carla Díaz' }]

function renderComponente(props: Partial<Parameters<typeof JugadoresEquipo>[0]> = {}) {
  return render(
    <JugadoresEquipo equipoId="equipo-1" jugadores={JUGADORES} disponibles={DISPONIBLES} {...props} />
  )
}

describe('JugadoresEquipo', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(añadirJugadorAEquipo).mockReset()
    vi.mocked(darDeBajaJugador).mockReset()
    vi.mocked(guardarDorsalYPosicionesJugador).mockReset()
    vi.stubGlobal('confirm', vi.fn(() => true))
  })

  it('muestra a los jugadores activos con su fecha de alta y a los de baja con su fecha de baja', () => {
    renderComponente()
    expect(screen.getByText('Ana López')).toBeInTheDocument()
    expect(screen.getByText('Alta el 01/09/2026')).toBeInTheDocument()
    expect(screen.getByText('Bea Ruiz')).toBeInTheDocument()
    expect(screen.getByText('Baja el 30/06/2026')).toBeInTheDocument()
  })

  it('muestra el dorsal de camiseta y la posición principal de un jugador', () => {
    renderComponente()
    expect(screen.getByText('#7', { exact: false })).toBeInTheDocument()
    expect(screen.getByText('Central')).toBeInTheDocument()
  })

  it('editar dorsal y posiciones abre el modal, guarda y refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(guardarDorsalYPosicionesJugador).mockResolvedValue({ ok: true })
    renderComponente()

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    expect(screen.getByText('Dorsal y posiciones — Ana López')).toBeInTheDocument()

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(guardarDorsalYPosicionesJugador).toHaveBeenCalledWith('ej-1', 7, [
      { posicion: 'central', esPrincipal: true },
    ])
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('solo ofrece "Dar de baja" a los jugadores activos', () => {
    renderComponente()
    expect(screen.getAllByRole('button', { name: 'Dar de baja' })).toHaveLength(1)
  })

  it('sin jugadores dados de alta, muestra el mensaje vacío', () => {
    renderComponente({ jugadores: [] })
    expect(screen.getByText('Este equipo todavía no tiene jugadores dados de alta.')).toBeInTheDocument()
  })

  it('camino feliz: añade un jugador disponible y refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(añadirJugadorAEquipo).mockResolvedValue({ ok: true })
    renderComponente()

    await usuario.selectOptions(screen.getByLabelText('Añadir jugador'), 'per-3')
    await usuario.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(añadirJugadorAEquipo).toHaveBeenCalledWith('equipo-1', 'per-3')
    expect(await screen.findByText('Alta el 01/09/2026')).toBeInTheDocument()
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('sin ningún jugador seleccionado, no llama a la acción', async () => {
    const usuario = userEvent.setup()
    renderComponente()

    await usuario.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(screen.getByText('Selecciona un jugador.')).toBeInTheDocument()
    expect(añadirJugadorAEquipo).not.toHaveBeenCalled()
  })

  it('sin jugadores disponibles, no muestra el formulario de alta', () => {
    renderComponente({ disponibles: [] })
    expect(screen.queryByLabelText('Añadir jugador')).not.toBeInTheDocument()
  })

  it('dar de baja pide confirmación y refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(darDeBajaJugador).mockResolvedValue({ ok: true })
    renderComponente()

    await usuario.click(screen.getByRole('button', { name: 'Dar de baja' }))

    expect(confirm).toHaveBeenCalled()
    expect(darDeBajaJugador).toHaveBeenCalledWith('ej-1')
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('si se cancela la confirmación, no llama a la acción', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => false))
    renderComponente()

    await usuario.click(screen.getByRole('button', { name: 'Dar de baja' }))

    expect(darDeBajaJugador).not.toHaveBeenCalled()
  })

  it('en error al añadir, muestra el mensaje', async () => {
    const usuario = userEvent.setup()
    vi.mocked(añadirJugadorAEquipo).mockResolvedValue({ ok: false, error: 'Ese jugador ya está de alta en este equipo.' })
    renderComponente()

    await usuario.selectOptions(screen.getByLabelText('Añadir jugador'), 'per-3')
    await usuario.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByText('Ese jugador ya está de alta en este equipo.')).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })
})
