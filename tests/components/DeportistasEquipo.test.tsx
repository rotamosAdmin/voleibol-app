import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import DeportistasEquipo from '@/app/admin/temporadas/[id]/equipos/[equipoId]/DeportistasEquipo'
import {
  añadirDeportistaAEquipo,
  darDeBajaDeportista,
  guardarDorsalYPosicionesDeportista,
} from '@/app/admin/temporadas/[id]/equipos/[equipoId]/deportistasActions'

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/admin/temporadas/[id]/equipos/[equipoId]/deportistasActions', () => ({
  añadirDeportistaAEquipo: vi.fn(),
  darDeBajaDeportista: vi.fn(),
  guardarDorsalYPosicionesDeportista: vi.fn(),
}))

const DEPORTISTAS = [
  {
    id: 'ej-1',
    personaId: 'per-1',
    nombre: 'Ana López',
    fechaAlta: '2026-09-01',
    fechaBaja: null,
    dorsalCamiseta: 7,
    posiciones: [{ posicion: 'central', esPrincipal: true }],
    capitania: null,
  },
  {
    id: 'ej-2',
    personaId: 'per-2',
    nombre: 'Bea Ruiz',
    fechaAlta: '2025-09-01',
    fechaBaja: '2026-06-30',
    dorsalCamiseta: null,
    posiciones: [],
    capitania: null,
  },
]

const DISPONIBLES = [{ id: 'per-3', nombre: 'Carla Díaz' }]

function renderComponente(props: Partial<Parameters<typeof DeportistasEquipo>[0]> = {}) {
  return render(
    <DeportistasEquipo equipoId="equipo-1" generoEquipo="femenino" deportistas={DEPORTISTAS} disponibles={DISPONIBLES} {...props} />
  )
}

describe('DeportistasEquipo', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(añadirDeportistaAEquipo).mockReset()
    vi.mocked(darDeBajaDeportista).mockReset()
    vi.mocked(guardarDorsalYPosicionesDeportista).mockReset()
    vi.stubGlobal('confirm', vi.fn(() => true))
  })

  it('muestra a los deportistas activos con su fecha de alta y a los de baja con su fecha de baja', () => {
    renderComponente()
    expect(screen.getByText('Ana López')).toBeInTheDocument()
    expect(screen.getByText('Alta el 01/09/2026')).toBeInTheDocument()
    expect(screen.getByText('Bea Ruiz')).toBeInTheDocument()
    expect(screen.getByText('Baja el 30/06/2026')).toBeInTheDocument()
  })

  it('muestra el dorsal de camiseta y la posición principal de un deportista', () => {
    renderComponente()
    expect(screen.getByRole('cell', { name: '7' })).toBeInTheDocument()
    expect(screen.getByText('Central')).toBeInTheDocument()
  })

  it('editar dorsal y posiciones abre el modal, guarda y refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(guardarDorsalYPosicionesDeportista).mockResolvedValue({ ok: true })
    renderComponente()

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    expect(screen.getByText('Dorsal, posiciones y capitanía — Ana López')).toBeInTheDocument()

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(guardarDorsalYPosicionesDeportista).toHaveBeenCalledWith('ej-1', 7, [
      { posicion: 'central', esPrincipal: true },
    ], null)
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('solo ofrece "Dar de baja" a los deportistas activos', () => {
    renderComponente()
    expect(screen.getAllByRole('button', { name: 'Dar de baja' })).toHaveLength(1)
  })

  it('sin deportistas dados de alta, muestra el mensaje vacío', () => {
    renderComponente({ deportistas: [] })
    expect(screen.getByText('Este equipo todavía no tiene deportistas dados de alta.')).toBeInTheDocument()
  })

  it('camino feliz: añade un deportista disponible y refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(añadirDeportistaAEquipo).mockResolvedValue({ ok: true })
    renderComponente()

    await usuario.selectOptions(screen.getByLabelText('Añadir deportista'), 'per-3')
    await usuario.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(añadirDeportistaAEquipo).toHaveBeenCalledWith('equipo-1', 'per-3')
    expect(await screen.findByText('Alta el 01/09/2026')).toBeInTheDocument()
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('sin ningún deportista seleccionado, no llama a la acción', async () => {
    const usuario = userEvent.setup()
    renderComponente()

    await usuario.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(screen.getByText('Selecciona un deportista.')).toBeInTheDocument()
    expect(añadirDeportistaAEquipo).not.toHaveBeenCalled()
  })

  it('sin deportistas disponibles, no muestra el formulario de alta', () => {
    renderComponente({ disponibles: [] })
    expect(screen.queryByLabelText('Añadir deportista')).not.toBeInTheDocument()
  })

  it('dar de baja pide confirmación y refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(darDeBajaDeportista).mockResolvedValue({ ok: true })
    renderComponente()

    await usuario.click(screen.getByRole('button', { name: 'Dar de baja' }))

    expect(confirm).toHaveBeenCalled()
    expect(darDeBajaDeportista).toHaveBeenCalledWith('ej-1')
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('si se cancela la confirmación, no llama a la acción', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => false))
    renderComponente()

    await usuario.click(screen.getByRole('button', { name: 'Dar de baja' }))

    expect(darDeBajaDeportista).not.toHaveBeenCalled()
  })

  it('en error al añadir, muestra el mensaje', async () => {
    const usuario = userEvent.setup()
    vi.mocked(añadirDeportistaAEquipo).mockResolvedValue({ ok: false, error: 'Ese deportista ya está de alta en este equipo.' })
    renderComponente()

    await usuario.selectOptions(screen.getByLabelText('Añadir deportista'), 'per-3')
    await usuario.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByText('Ese deportista ya está de alta en este equipo.')).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  describe('capitanía (feature #640)', () => {
    const PLANTILLA = [
      { ...DEPORTISTAS[0], capitania: 'capitan' as const },
      { id: 'ej-3', personaId: 'per-4', nombre: 'Dana Gil', fechaAlta: '2026-09-02', fechaBaja: null, dorsalCamiseta: 3, posiciones: [], capitania: null },
      // De baja: conserva el dato, pero ya no muestra el distintivo.
      { ...DEPORTISTAS[1], capitania: 'subcapitan' as const },
    ]

    it('muestra el distintivo de capitanía solo en altas activas, rotulado según el género del equipo', () => {
      renderComponente({ deportistas: PLANTILLA })
      expect(screen.getByRole('img', { name: 'Capitana' })).toBeInTheDocument()
      expect(screen.queryByRole('img', { name: 'Subcapitana' })).not.toBeInTheDocument()
    })

    it('asignar un cargo ocupado avisa de a quién sustituye y lo envía al guardar', async () => {
      const usuario = userEvent.setup()
      vi.mocked(guardarDorsalYPosicionesDeportista).mockResolvedValue({ ok: true })
      renderComponente({ deportistas: PLANTILLA })

      const filaCarla = screen.getByText('Dana Gil').closest('tr')!
      await usuario.click(within(filaCarla).getByRole('button', { name: 'Editar' }))
      await usuario.selectOptions(screen.getByLabelText('Capitanía'), 'capitan')

      expect(screen.getByText('Sustituye a Ana López, que quedará sin capitanía.')).toBeInTheDocument()

      await usuario.click(screen.getByRole('button', { name: 'Guardar' }))
      expect(guardarDorsalYPosicionesDeportista).toHaveBeenCalledWith('ej-3', 3, [], 'capitan')
    })

    it('el selector parte del cargo actual y permite quitarlo', async () => {
      const usuario = userEvent.setup()
      vi.mocked(guardarDorsalYPosicionesDeportista).mockResolvedValue({ ok: true })
      renderComponente({ deportistas: PLANTILLA })

      const filaAna = screen.getByText('Ana López').closest('tr')!
      await usuario.click(within(filaAna).getByRole('button', { name: 'Editar' }))
      expect(screen.getByLabelText('Capitanía')).toHaveValue('capitan')

      await usuario.selectOptions(screen.getByLabelText('Capitanía'), '')
      await usuario.click(screen.getByRole('button', { name: 'Guardar' }))
      expect(guardarDorsalYPosicionesDeportista).toHaveBeenCalledWith('ej-1', 7, [{ posicion: 'central', esPrincipal: true }], null)
    })
  })

  describe('ordenación (feature #640)', () => {
    const PLANTILLA = [
      { ...DEPORTISTAS[0], nombre: 'Bea', dorsalCamiseta: 9, fechaAlta: '2026-09-03' },
      { ...DEPORTISTAS[0], id: 'ej-a', personaId: 'per-a', nombre: 'Ana', dorsalCamiseta: 12, fechaAlta: '2026-09-01' },
      { ...DEPORTISTAS[0], id: 'ej-c', personaId: 'per-c', nombre: 'Cris', dorsalCamiseta: 1, fechaAlta: '2026-09-02' },
      { ...DEPORTISTAS[1], nombre: 'Aaron de baja' },
    ]

    function nombresEnOrden() {
      return screen.getAllByRole('row').slice(1).map((fila) => within(fila).getAllByRole('cell')[1].textContent?.trim())
    }

    it('por defecto, por nombre, con las bajas al final', () => {
      renderComponente({ deportistas: PLANTILLA })
      expect(nombresEnOrden()).toEqual(['AnaCentral', 'BeaCentral', 'CrisCentral', 'Aaron de baja'])
    })

    it('pulsando las cabeceras ordena por dorsal o fecha de alta, y la segunda vez en descendente', async () => {
      const usuario = userEvent.setup()
      renderComponente({ deportistas: PLANTILLA })

      await usuario.click(screen.getByRole('button', { name: 'Dorsal' }))
      expect(nombresEnOrden()).toEqual(['CrisCentral', 'BeaCentral', 'AnaCentral', 'Aaron de baja'])

      await usuario.click(screen.getByRole('button', { name: 'Dorsal' }))
      expect(nombresEnOrden()).toEqual(['AnaCentral', 'BeaCentral', 'CrisCentral', 'Aaron de baja'])

      await usuario.click(screen.getByRole('button', { name: 'Alta' }))
      expect(nombresEnOrden()).toEqual(['AnaCentral', 'CrisCentral', 'BeaCentral', 'Aaron de baja'])
    })

    it('no hay desplegable de "Ordenar por"', () => {
      renderComponente({ deportistas: PLANTILLA, disponibles: [] })
      expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    })
  })
})
