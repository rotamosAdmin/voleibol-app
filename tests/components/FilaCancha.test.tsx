import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FilaCancha from '@/app/admin/pabellones/FilaCancha'
import { crearSupabaseMock, type SupabaseMock } from './mocks/crearSupabaseMock'
import { inputJuntoAEtiqueta } from './helpers/porEtiqueta'

const routerRefresh = vi.fn()
let supabase: SupabaseMock

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/lib/supabaseClient', () => ({
  crearClienteSupabase: () => supabase,
}))

function crearCancha(overrides: Partial<{
  id: string
  nombre: string
  balones_v4000: number
  balones_v5000: number
  disponiblesV4000: number
  disponiblesV5000: number
}> = {}) {
  return {
    id: 'cancha-1',
    nombre: 'Pista 1',
    balones_v4000: 10,
    balones_v5000: 0,
    disponiblesV4000: 8,
    disponiblesV5000: 0,
    ...overrides,
  }
}

describe('FilaCancha', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    routerRefresh.mockClear()
  })

  it('muestra el bloque V5000 solo si balones_v5000 > 0', () => {
    const { rerender } = render(<FilaCancha cancha={crearCancha()} />)
    expect(screen.queryByText(/V5000:/)).not.toBeInTheDocument()

    rerender(<FilaCancha cancha={crearCancha({ balones_v5000: 5, disponiblesV5000: 5 })} />)
    expect(screen.getByText(/V5000:/)).toBeInTheDocument()
  })

  it('guardar sin nombre: muestra el error y no llama a update', async () => {
    const usuario = userEvent.setup()
    render(<FilaCancha cancha={crearCancha()} />)

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.clear(inputJuntoAEtiqueta('Nombre de la cancha'))
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Ponle un nombre a la cancha.')).toBeInTheDocument()
    expect(supabase.from).not.toHaveBeenCalled()
  })

  it('guardar correcto: update({ nombre, balones_v4000, balones_v5000 }) tratando valores no numéricos como 0', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ error: null })
    render(<FilaCancha cancha={crearCancha()} />)

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.clear(inputJuntoAEtiqueta('Balones V4000'))
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await screen.findByRole('button', { name: 'Editar' })
    expect(routerRefresh).toHaveBeenCalled()
    const builder = supabase.from.mock.results[0].value
    expect(builder.update).toHaveBeenCalledWith({ nombre: 'Pista 1', balones_v4000: 0, balones_v5000: 0 })
    expect(builder.eq).toHaveBeenCalledWith('id', 'cancha-1')
  })

  it('"Cancelar" revierte los campos al valor original de la prop', async () => {
    const usuario = userEvent.setup()
    render(<FilaCancha cancha={crearCancha()} />)

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    const inputNombre = inputJuntoAEtiqueta('Nombre de la cancha')
    await usuario.clear(inputNombre)
    await usuario.type(inputNombre, 'Otro nombre')
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.getByText('Pista 1')).toBeInTheDocument()
    expect(supabase.from).not.toHaveBeenCalled()
  })

  it('borrar sin confirmar: no llama a delete', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => false))
    render(<FilaCancha cancha={crearCancha()} />)

    await usuario.click(screen.getByRole('button', { name: 'Borrar Pista 1' }))

    expect(supabase.from).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })
})
