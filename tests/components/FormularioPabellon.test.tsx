import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioPabellon from '@/app/admin/pabellones/FormularioPabellon'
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

describe('FormularioPabellon', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    routerRefresh.mockClear()
  })

  it('sin nombre, no llama a insert y muestra el error', async () => {
    const usuario = userEvent.setup()
    render(<FormularioPabellon />)

    await usuario.click(screen.getByRole('button', { name: 'Añadir pabellón' }))

    expect(await screen.findByText('El nombre del pabellón es obligatorio.')).toBeInTheDocument()
    expect(supabase.from).not.toHaveBeenCalled()
  })

  it('con "1 cancha" (por defecto): crea el pabellón y una sola cancha "Pista única"', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ data: { id: 'pabellon-1' }, error: null })
    supabase.encolarFrom({ error: null })
    render(<FormularioPabellon />)

    await usuario.type(inputJuntoAEtiqueta('Nombre del pabellón'), 'Pabellón Norte')
    await usuario.type(inputJuntoAEtiqueta('Balones V4000'), '10')
    await usuario.click(screen.getByRole('button', { name: 'Añadir pabellón' }))

    await screen.findByRole('button', { name: 'Añadir pabellón' })
    expect(routerRefresh).toHaveBeenCalled()

    expect(supabase.from).toHaveBeenNthCalledWith(1, 'pabellones')
    const builderPabellon = supabase.from.mock.results[0].value
    expect(builderPabellon.insert).toHaveBeenCalledWith({ nombre: 'Pabellón Norte', direccion: null })

    expect(supabase.from).toHaveBeenNthCalledWith(2, 'canchas')
    const builderCanchas = supabase.from.mock.results[1].value
    expect(builderCanchas.insert).toHaveBeenCalledWith([
      { pabellon_id: 'pabellon-1', nombre: 'Pista única', balones_v4000: 10, balones_v5000: 0 },
    ])
  })

  it('cambiando a "2 canchas": aparecen los campos de Pista 2 y crea dos filas en canchas', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ data: { id: 'pabellon-2' }, error: null })
    supabase.encolarFrom({ error: null })
    render(<FormularioPabellon />)

    await usuario.type(inputJuntoAEtiqueta('Nombre del pabellón'), 'Pabellón Sur')
    await usuario.selectOptions(selectJuntoAEtiqueta('Número de canchas'), '2')

    expect(screen.getByText('Pista 1 · V4000')).toBeInTheDocument()
    expect(screen.getByText('Pista 2 · V4000')).toBeInTheDocument()

    await usuario.type(inputJuntoAEtiqueta('Pista 1 · V4000'), '5')
    await usuario.type(inputJuntoAEtiqueta('Pista 2 · V4000'), '7')
    await usuario.type(inputJuntoAEtiqueta('Pista 2 · V5000'), '3')

    await usuario.click(screen.getByRole('button', { name: 'Añadir pabellón' }))

    await screen.findByRole('button', { name: 'Añadir pabellón' })
    const builderCanchas = supabase.from.mock.results[1].value
    expect(builderCanchas.insert).toHaveBeenCalledWith([
      { pabellon_id: 'pabellon-2', nombre: 'Pista 1', balones_v4000: 5, balones_v5000: 0 },
      { pabellon_id: 'pabellon-2', nombre: 'Pista 2', balones_v4000: 7, balones_v5000: 3 },
    ])
  })

  it('si falla el insert de pabellones, no continúa (no intenta crear canchas)', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ data: null, error: { message: 'fallo de red' } })
    render(<FormularioPabellon />)

    await usuario.type(inputJuntoAEtiqueta('Nombre del pabellón'), 'Pabellón Este')
    await usuario.click(screen.getByRole('button', { name: 'Añadir pabellón' }))

    expect(await screen.findByText('No se ha podido crear el pabellón: fallo de red')).toBeInTheDocument()
    expect(supabase.from).toHaveBeenCalledTimes(1)
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('si el pabellón se crea pero falla el insert de canchas, muestra el mensaje específico', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ data: { id: 'pabellon-3' }, error: null })
    supabase.encolarFrom({ error: { message: 'fallo canchas' } })
    render(<FormularioPabellon />)

    await usuario.type(inputJuntoAEtiqueta('Nombre del pabellón'), 'Pabellón Oeste')
    await usuario.click(screen.getByRole('button', { name: 'Añadir pabellón' }))

    expect(
      await screen.findByText('El pabellón se creó, pero hubo un problema creando las canchas: fallo canchas')
    ).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })
})
