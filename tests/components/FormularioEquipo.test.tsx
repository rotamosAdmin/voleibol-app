import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioEquipo from '@/app/admin/equipos/FormularioEquipo'
import { crearSupabaseMock, type SupabaseMock } from './mocks/crearSupabaseMock'
import { selectJuntoAEtiqueta, inputJuntoAEtiqueta } from './helpers/porEtiqueta'

const routerRefresh = vi.fn()
let supabase: SupabaseMock

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/lib/supabaseClient', () => ({
  crearClienteSupabase: () => supabase,
}))

async function rellenarFormulario(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.type(inputJuntoAEtiqueta('Nombre del equipo'), 'Infantil femenino A')
  await usuario.selectOptions(selectJuntoAEtiqueta('Tipo de liga'), 'federado')
  await usuario.selectOptions(selectJuntoAEtiqueta('Categoría'), 'infantil')
  await usuario.selectOptions(selectJuntoAEtiqueta('Género'), 'femenino')
}

describe('FormularioEquipo', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    routerRefresh.mockClear()
  })

  it('con campos incompletos, no llama a insert y muestra el error', async () => {
    const usuario = userEvent.setup()
    render(<FormularioEquipo />)

    await usuario.click(screen.getByRole('button', { name: 'Añadir equipo' }))

    expect(await screen.findByText('Completa nombre, tipo de liga, categoría y género.')).toBeInTheDocument()
    expect(supabase.from).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('camino feliz: crea el equipo, limpia el formulario y refresca', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ error: null })
    render(<FormularioEquipo />)

    await rellenarFormulario(usuario)
    await usuario.click(screen.getByRole('button', { name: 'Añadir equipo' }))

    await screen.findByRole('button', { name: 'Añadir equipo' })
    expect(routerRefresh).toHaveBeenCalled()

    const builderDelInsert = supabase.from.mock.results[0].value
    expect(builderDelInsert.insert).toHaveBeenCalledWith({
      nombre: 'Infantil femenino A',
      tipo_liga: 'federado',
      categoria: 'infantil',
      genero: 'femenino',
    })
    expect(inputJuntoAEtiqueta('Nombre del equipo')).toHaveValue('')
  })

  it('nombre duplicado (23505): muestra un mensaje específico', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ error: { code: '23505', message: 'duplicate key' } })
    render(<FormularioEquipo />)

    await rellenarFormulario(usuario)
    await usuario.click(screen.getByRole('button', { name: 'Añadir equipo' }))

    expect(await screen.findByText('Ya existe un equipo con ese nombre. Elige uno distinto.')).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('otro error: muestra el mensaje genérico con el detalle', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ error: { code: '500', message: 'fallo de red' } })
    render(<FormularioEquipo />)

    await rellenarFormulario(usuario)
    await usuario.click(screen.getByRole('button', { name: 'Añadir equipo' }))

    expect(await screen.findByText('No se ha podido crear el equipo: fallo de red')).toBeInTheDocument()
  })
})
