import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FilaPabellon from '@/app/admin/pabellones/FilaPabellon'
import { crearSupabaseMock, type SupabaseMock } from './mocks/crearSupabaseMock'

const routerRefresh = vi.fn()
let supabase: SupabaseMock

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/lib/supabaseClient', () => ({
  crearClienteSupabase: () => supabase,
}))

const CANCHA = {
  id: 'cancha-1',
  nombre: 'Pista 1',
  balones_v4000: 10,
  balones_v5000: 0,
  disponiblesV4000: 8,
  disponiblesV5000: 0,
}

function crearPabellon(overrides: Partial<{ id: string; nombre: string; direccion: string | null; canchas: typeof CANCHA[] }> = {}) {
  return {
    id: 'pabellon-1',
    nombre: 'Pabellón Norte',
    direccion: 'Calle Mayor, 1',
    canchas: [] as (typeof CANCHA)[],
    ...overrides,
  }
}

describe('FilaPabellon', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    routerRefresh.mockClear()
  })

  it('renderiza sus FilaCancha hijas y el FormularioCancha para añadir otra cancha', () => {
    render(<FilaPabellon pabellon={crearPabellon({ canchas: [CANCHA] })} />)

    expect(screen.getByText('Pista 1')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '+ Añadir otra cancha' })).toBeInTheDocument()
  })

  it('guardar sin nombre: muestra el error y no llama a update', async () => {
    const usuario = userEvent.setup()
    render(<FilaPabellon pabellon={crearPabellon()} />)

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    const [inputNombre] = screen.getAllByRole('textbox')
    await usuario.clear(inputNombre)
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('El nombre no puede quedar vacío.')).toBeInTheDocument()
    expect(supabase.from).not.toHaveBeenCalled()
  })

  it('guardar correcto: update({ nombre, direccion }), sale de edición y refresca', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ error: null })
    render(<FilaPabellon pabellon={crearPabellon()} />)

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    const [inputNombre, inputDireccion] = screen.getAllByRole('textbox')
    await usuario.clear(inputNombre)
    await usuario.type(inputNombre, '  Pabellón Sur  ')
    await usuario.clear(inputDireccion)
    await usuario.type(inputDireccion, 'Calle Nueva, 2')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await screen.findByRole('button', { name: 'Editar' })
    expect(routerRefresh).toHaveBeenCalled()
    const builder = supabase.from.mock.results[0].value
    expect(builder.update).toHaveBeenCalledWith({ nombre: 'Pabellón Sur', direccion: 'Calle Nueva, 2' })
    expect(builder.eq).toHaveBeenCalledWith('id', 'pabellon-1')
  })

  it('guardar con dirección vacía tras recortar: envía direccion: null', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ error: null })
    render(<FilaPabellon pabellon={crearPabellon()} />)

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    const [, inputDireccion] = screen.getAllByRole('textbox')
    await usuario.clear(inputDireccion)
    await usuario.type(inputDireccion, '   ')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await screen.findByRole('button', { name: 'Editar' })
    const builder = supabase.from.mock.results[0].value
    expect(builder.update).toHaveBeenCalledWith({ nombre: 'Pabellón Norte', direccion: null })
  })

  it('borrar con confirm() cancelado: no llama a delete', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => false))
    render(<FilaPabellon pabellon={crearPabellon()} />)

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(supabase.from).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('borrar confirmado: borra el pabellón y refresca', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    supabase.encolarFrom({ error: null })
    render(<FilaPabellon pabellon={crearPabellon()} />)

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(confirm).toHaveBeenCalledWith(
      '¿Borrar el pabellón "Pabellón Norte" y sus canchas? Esta acción no se puede deshacer.'
    )
    await screen.findByRole('button', { name: 'Borrar' })
    expect(routerRefresh).toHaveBeenCalled()
    const builder = supabase.from.mock.results[0].value
    expect(builder.delete).toHaveBeenCalled()
    expect(builder.eq).toHaveBeenCalledWith('id', 'pabellon-1')
  })

  it('borrar con error de FK: usa el mensaje de mensajeErrorBorrado', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    supabase.encolarFrom({ error: { code: '23503', message: 'fk violation' } })
    render(<FilaPabellon pabellon={crearPabellon()} />)

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(
      await screen.findByText(
        'No se puede borrar "Pabellón Norte" porque todavía tiene entrenamientos, partidos u horarios asociados. Elimina primero esos elementos.'
      )
    ).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })
})
