import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioIncidencia from '@/app/entrenador/incidencia/nueva/FormularioIncidencia'
import { cargarContextoIncidencia, crearIncidencia } from '@/app/entrenador/incidencia/nueva/actions'

// Migrado a Server Action en la techdebt #118: la carga de contexto y el
// envío de la incidencia llaman a app/entrenador/incidencia/nueva/actions.ts
// en vez de al SDK de Supabase directamente. Desde la sub-issue 120.5 (issue
// #181) la subida de la foto también se hace en el servidor (dentro de
// crearIncidencia(), no ejercida aquí — ver tests/lib/incidenciasActions.test.ts),
// así que este componente ya no instancia ningún cliente de Supabase.
//
// Rediseño (issue #225, docs/DESIGN.md §20.8): la anatomía visual pasa a
// components/ui/IncidentForm.tsx — este archivo cubre la orquestación de
// FormularioIncidencia (searchParams, actions, enlace "Volver", pantalla de
// confirmación), no la composición del formulario en sí.

const routerPush = vi.fn()
let searchParams: URLSearchParams

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush }),
  useSearchParams: () => searchParams,
}))

vi.mock('@/app/entrenador/incidencia/nueva/actions', () => ({
  cargarContextoIncidencia: vi.fn(),
  crearIncidencia: vi.fn(),
}))

const PABELLON_DOS_CANCHAS = {
  id: 'pab-1',
  nombre: 'Benlliure',
  canchas: [
    { id: 'cancha-1', nombre: 'Pista 1' },
    { id: 'cancha-2', nombre: 'Pista 2' },
  ],
}

describe('FormularioIncidencia — general (sin sesión ni partido)', () => {
  beforeEach(() => {
    searchParams = new URLSearchParams()
    routerPush.mockClear()
    vi.mocked(cargarContextoIncidencia).mockReset()
    vi.mocked(crearIncidencia).mockReset()
  })

  it('carga los pabellones y pide indicar dónde ha pasado antes de enviar', async () => {
    const usuario = userEvent.setup()
    vi.mocked(cargarContextoIncidencia).mockResolvedValue({ contexto: null, pabellones: [PABELLON_DOS_CANCHAS] })
    render(<FormularioIncidencia />)

    expect(await screen.findByText('Reportar incidencia')).toBeInTheDocument()
    expect(screen.queryByText('Desde el menú')).not.toBeInTheDocument()

    await usuario.click(screen.getByRole('button', { name: 'Red' }))
    await usuario.click(screen.getByRole('button', { name: 'Enviar incidencia' }))

    expect(await screen.findByText('Indica en qué pabellón ha pasado.')).toBeInTheDocument()
  })

  it('sin tipo elegido, no deja enviar aunque haya pabellón', async () => {
    const usuario = userEvent.setup()
    vi.mocked(cargarContextoIncidencia).mockResolvedValue({ contexto: null, pabellones: [PABELLON_DOS_CANCHAS] })
    render(<FormularioIncidencia />)
    await screen.findByText('Reportar incidencia')

    await usuario.selectOptions(screen.getByRole('combobox'), 'pab-1')
    await usuario.click(screen.getByRole('button', { name: 'Enviar incidencia' }))

    expect(await screen.findByText('Selecciona el tipo de incidencia.')).toBeInTheDocument()
  })

  it('camino feliz: llama a crearIncidencia con pabellón/cancha y muestra la confirmación', async () => {
    const usuario = userEvent.setup()
    vi.mocked(cargarContextoIncidencia).mockResolvedValue({ contexto: null, pabellones: [PABELLON_DOS_CANCHAS] })
    vi.mocked(crearIncidencia).mockResolvedValue({ ok: true, id: 'incidencia-1', avisoFoto: null })
    render(<FormularioIncidencia />)
    await screen.findByText('Reportar incidencia')

    await usuario.selectOptions(screen.getAllByRole('combobox')[0], 'pab-1')
    await usuario.selectOptions(screen.getAllByRole('combobox')[1], 'cancha-2')
    await usuario.click(screen.getByRole('button', { name: 'Material' }))
    await usuario.type(screen.getByPlaceholderText('Cuéntanos qué ha pasado…'), 'Falta una red')
    await usuario.click(screen.getByRole('button', { name: 'Enviar incidencia' }))

    expect(await screen.findByText('Incidencia enviada. Gracias por avisar.')).toBeInTheDocument()
    expect(crearIncidencia).toHaveBeenCalledWith(
      expect.objectContaining({
        pabellonId: 'pab-1',
        canchaId: 'cancha-2',
        tipo: 'material',
        descripcion: 'Falta una red',
      })
    )
  })

  it('si crearIncidencia falla, muestra el error', async () => {
    const usuario = userEvent.setup()
    vi.mocked(cargarContextoIncidencia).mockResolvedValue({ contexto: null, pabellones: [PABELLON_DOS_CANCHAS] })
    vi.mocked(crearIncidencia).mockResolvedValue({ ok: false, error: 'No se ha podido enviar la incidencia: fallo de red' })
    render(<FormularioIncidencia />)
    await screen.findByText('Reportar incidencia')

    await usuario.selectOptions(screen.getAllByRole('combobox')[0], 'pab-1')
    await usuario.click(screen.getByRole('button', { name: 'Material' }))
    await usuario.click(screen.getByRole('button', { name: 'Enviar incidencia' }))

    expect(await screen.findByText('No se ha podido enviar la incidencia: fallo de red')).toBeInTheDocument()
  })
})

describe('FormularioIncidencia — asociada a una sesión', () => {
  beforeEach(() => {
    searchParams = new URLSearchParams({ sesionId: 'sesion-1' })
    routerPush.mockClear()
    vi.mocked(cargarContextoIncidencia).mockReset()
    vi.mocked(crearIncidencia).mockReset()
  })

  it('muestra el contexto de la sesión y no pide pabellón', async () => {
    vi.mocked(cargarContextoIncidencia).mockResolvedValue({
      contexto: { equipo: 'Alevín A', lugar: 'Benlliure · Pista 1', entrenador: 'Ana' },
      pabellones: [],
    })
    render(<FormularioIncidencia />)

    expect(await screen.findByText('Reportar incidencia')).toBeInTheDocument()
    expect(screen.getByText('Desde el entrenamiento de hoy')).toBeInTheDocument()
    expect(screen.getByText('Alevín A')).toBeInTheDocument()
    expect(screen.getByText('Benlliure · Pista 1')).toBeInTheDocument()
    expect(screen.getByText('Entrenador: Ana')).toBeInTheDocument()
    expect(screen.queryByText('Pabellón')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Volver al entrenamiento/ })).toHaveAttribute('href', '/entrenador/sesion/sesion-1')
    expect(cargarContextoIncidencia).toHaveBeenCalledWith('sesion-1', null)
  })
})
