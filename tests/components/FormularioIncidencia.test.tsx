import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioIncidencia from '@/app/entrenador/incidencia/nueva/FormularioIncidencia'
import { crearSupabaseMock, type SupabaseMock } from './mocks/crearSupabaseMock'

const routerPush = vi.fn()
let supabase: SupabaseMock
let searchParams: URLSearchParams

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush }),
  useSearchParams: () => searchParams,
}))

vi.mock('@/lib/supabaseClient', () => ({
  crearClienteSupabase: () => supabase,
}))

const PABELLON_DOS_CANCHAS = {
  id: 'pab-1',
  nombre: 'Benlliure',
  canchas: [
    { id: 'cancha-1', nombre: 'Pista 1' },
    { id: 'cancha-2', nombre: 'Pista 2' },
  ],
}

describe('FormularioIncidencia — independiente (sin sesión ni partido)', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    searchParams = new URLSearchParams()
    routerPush.mockClear()
  })

  it('carga los pabellones y pide indicar dónde ha pasado antes de enviar', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ data: [PABELLON_DOS_CANCHAS], error: null })
    render(<FormularioIncidencia />)

    expect(await screen.findByText('Incidencia general')).toBeInTheDocument()

    await usuario.click(screen.getByRole('button', { name: 'Red' }))
    await usuario.click(screen.getByRole('button', { name: 'Enviar incidencia' }))

    expect(await screen.findByText('Indica en qué pabellón ha pasado.')).toBeInTheDocument()
  })

  it('sin tipo elegido, no deja enviar aunque haya pabellón', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ data: [PABELLON_DOS_CANCHAS], error: null })
    render(<FormularioIncidencia />)
    await screen.findByText('Incidencia general')

    await usuario.selectOptions(screen.getByRole('combobox'), 'pab-1')
    await usuario.click(screen.getByRole('button', { name: 'Enviar incidencia' }))

    expect(await screen.findByText('Selecciona el tipo de incidencia.')).toBeInTheDocument()
  })

  it('camino feliz: envía la incidencia con pabellón/cancha y avisa al admin por email', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ data: [PABELLON_DOS_CANCHAS], error: null }) // carga de pabellones
    supabase.encolarFrom({ data: { id: 'incidencia-1' }, error: null }) // insert incidencia
    render(<FormularioIncidencia />)
    await screen.findByText('Incidencia general')

    await usuario.selectOptions(screen.getAllByRole('combobox')[0], 'pab-1')
    await usuario.selectOptions(screen.getAllByRole('combobox')[1], 'cancha-2')
    await usuario.click(screen.getByRole('button', { name: 'Material' }))
    await usuario.type(screen.getByPlaceholderText('Cuéntanos qué ha pasado…'), 'Falta una red')
    await usuario.click(screen.getByRole('button', { name: 'Enviar incidencia' }))

    expect(await screen.findByText('Incidencia enviada. Gracias por avisar.')).toBeInTheDocument()

    const builderDelInsert = supabase.from.mock.results[1].value
    expect(builderDelInsert.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        pabellon_id: 'pab-1',
        cancha_id: 'cancha-2',
        tipo: 'material',
        descripcion: 'Falta una red',
        reportado_por: 'usuario-test',
      })
    )
    expect(fetch).toHaveBeenCalledWith(
      '/api/notificar-incidencia',
      expect.objectContaining({ body: JSON.stringify({ incidenciaId: 'incidencia-1' }) })
    )
  })
})

describe('FormularioIncidencia — asociada a una sesión', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    searchParams = new URLSearchParams({ sesionId: 'sesion-1' })
    routerPush.mockClear()
  })

  it('muestra el contexto de la sesión y no pide pabellón', async () => {
    supabase.encolarFrom({
      data: {
        equipos: { nombre: 'Alevín A' },
        canchas: { nombre: 'Pista 1', pabellones: { nombre: 'Benlliure' } },
      },
      error: null,
    })
    render(<FormularioIncidencia />)

    expect(await screen.findByText('Alevín A · Benlliure · Pista 1')).toBeInTheDocument()
    expect(screen.queryByText('Pabellón')).not.toBeInTheDocument()
    expect(screen.getByText('Reportar incidencia')).toBeInTheDocument()
  })
})
