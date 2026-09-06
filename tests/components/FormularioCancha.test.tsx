import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioCancha from '@/app/admin/pabellones/FormularioCancha'
import { crearSupabaseMock, type SupabaseMock } from './mocks/crearSupabaseMock'

const routerRefresh = vi.fn()
let supabase: SupabaseMock

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/lib/supabaseClient', () => ({
  crearClienteSupabase: () => supabase,
}))

async function abrirFormulario(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.click(screen.getByRole('button', { name: '+ Añadir otra cancha' }))
}

describe('FormularioCancha', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    routerRefresh.mockClear()
  })

  it('empieza colapsado, mostrando solo el botón para añadir', () => {
    render(<FormularioCancha pabellonId="pabellon-1" />)
    expect(screen.getByRole('button', { name: '+ Añadir otra cancha' })).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('Pista 3')).not.toBeInTheDocument()
  })

  it('sin nombre: muestra el error y no llama a insert', async () => {
    const usuario = userEvent.setup()
    render(<FormularioCancha pabellonId="pabellon-1" />)

    await abrirFormulario(usuario)
    await usuario.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByText('Ponle un nombre a la cancha.')).toBeInTheDocument()
    expect(supabase.from).not.toHaveBeenCalled()
  })

  it('alta correcta: inserta la cancha y vuelve a colapsar el formulario', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ error: null })
    render(<FormularioCancha pabellonId="pabellon-1" />)

    await abrirFormulario(usuario)
    await usuario.type(screen.getByPlaceholderText('Pista 3'), 'Pista 3')
    await usuario.type(screen.getByPlaceholderText('V4000'), '12')
    await usuario.click(screen.getByRole('button', { name: 'Añadir' }))

    await screen.findByRole('button', { name: '+ Añadir otra cancha' })
    expect(routerRefresh).toHaveBeenCalled()
    const builder = supabase.from.mock.results[0].value
    expect(builder.insert).toHaveBeenCalledWith({
      pabellon_id: 'pabellon-1',
      nombre: 'Pista 3',
      balones_v4000: 12,
      balones_v5000: 0,
    })
  })

  it('si falla el insert: muestra el mensaje de error y no colapsa el formulario', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ error: { message: 'fallo de red' } })
    render(<FormularioCancha pabellonId="pabellon-1" />)

    await abrirFormulario(usuario)
    await usuario.type(screen.getByPlaceholderText('Pista 3'), 'Pista 3')
    await usuario.click(screen.getByRole('button', { name: 'Añadir' }))

    expect(await screen.findByText('No se ha podido añadir: fallo de red')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Pista 3')).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })
})
