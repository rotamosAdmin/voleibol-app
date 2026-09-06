import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FilaEquipo from '@/app/admin/equipos/FilaEquipo'
import { crearSupabaseMock, type SupabaseMock } from './mocks/crearSupabaseMock'

const routerRefresh = vi.fn()
let supabase: SupabaseMock

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/lib/supabaseClient', () => ({
  crearClienteSupabase: () => supabase,
}))

const EQUIPO = {
  id: 'equipo-1',
  nombre: 'Infantil femenino A',
  tipo_liga: 'federado',
  categoria: 'infantil',
  genero: 'femenino',
  entrenador_principal: { nombre: 'Marta Ruiz' },
  entrenador_secundario: null,
}

function renderFila(equipo = EQUIPO) {
  return render(<FilaEquipo equipo={equipo} />)
}

describe('FilaEquipo — vista normal', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    routerRefresh.mockClear()
  })

  it('muestra nombre, clasificación y entrenador principal', () => {
    renderFila()

    expect(screen.getByRole('link', { name: 'Infantil femenino A' })).toHaveAttribute('href', '/admin/equipos/equipo-1')
    expect(screen.getByText('Federado')).toBeInTheDocument()
    expect(screen.getByText('Infantil')).toBeInTheDocument()
    expect(screen.getByText('Femenino')).toBeInTheDocument()
    expect(screen.getByText('Marta Ruiz')).toBeInTheDocument()
    expect(screen.queryByText('Faltan datos por rellenar')).not.toBeInTheDocument()
  })

  it('muestra el segundo entrenador cuando lo hay', () => {
    renderFila({ ...EQUIPO, entrenador_secundario: { nombre: 'Pedro Gómez' } })
    expect(screen.getByText(/2º: Pedro Gómez/)).toBeInTheDocument()
  })

  it('sin entrenador principal, avisa; y avisa si falta clasificar', () => {
    renderFila({ ...EQUIPO, tipo_liga: null, entrenador_principal: null })
    expect(screen.getByText('Sin entrenador principal')).toBeInTheDocument()
    expect(screen.getByText('Faltan datos por rellenar')).toBeInTheDocument()
  })
})

describe('FilaEquipo — editar', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    routerRefresh.mockClear()
  })

  it('precarga los valores actuales al entrar en edición', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await usuario.click(screen.getByRole('button', { name: 'Editar' }))

    expect(screen.getByDisplayValue('Infantil femenino A')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Federado')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Infantil')).toBeInTheDocument()
    expect(screen.getByDisplayValue('Femenino')).toBeInTheDocument()
  })

  it('con el nombre vacío, no guarda y muestra el error', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.clear(screen.getByDisplayValue('Infantil femenino A'))

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Completa nombre, tipo de liga, categoría y género.')).toBeInTheDocument()
    expect(supabase.from).not.toHaveBeenCalled()
  })

  it('camino feliz: guarda con el nombre recortado, sale de edición y refresca', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ error: null })
    renderFila()
    await usuario.click(screen.getByRole('button', { name: 'Editar' }))

    const input = screen.getByDisplayValue('Infantil femenino A')
    await usuario.clear(input)
    await usuario.type(input, '  Infantil femenino B  ')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await screen.findByRole('button', { name: 'Editar' })
    expect(routerRefresh).toHaveBeenCalled()

    const builderDelUpdate = supabase.from.mock.results[0].value
    expect(builderDelUpdate.update).toHaveBeenCalledWith({
      nombre: 'Infantil femenino B',
      tipo_liga: 'federado',
      categoria: 'infantil',
      genero: 'femenino',
    })
    expect(builderDelUpdate.eq).toHaveBeenCalledWith('id', 'equipo-1')
  })

  it('nombre duplicado (23505): muestra un mensaje específico y no sale de edición', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ error: { code: '23505', message: 'duplicate key' } })
    renderFila()
    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Ya existe otro equipo con ese nombre. Elige uno distinto.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeInTheDocument()
  })

  it('cancelar restaura el nombre original y sale de edición sin guardar', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    const input = screen.getByDisplayValue('Infantil femenino A')
    await usuario.clear(input)
    await usuario.type(input, 'Otro nombre')

    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.getByRole('link', { name: 'Infantil femenino A' })).toBeInTheDocument()
    expect(supabase.from).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })
})

describe('FilaEquipo — borrar', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    routerRefresh.mockClear()
  })

  it('sin confirmar, no borra', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => false))
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(supabase.from).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('confirmado, borra el equipo y refresca', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    supabase.encolarFrom({ error: null })
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(confirm).toHaveBeenCalledWith('¿Borrar el equipo "Infantil femenino A"? Esta acción no se puede deshacer.')
    await screen.findByRole('button', { name: 'Borrar' })
    expect(routerRefresh).toHaveBeenCalled()
    const builderDelDelete = supabase.from.mock.results[0].value
    expect(builderDelDelete.delete).toHaveBeenCalled()
    expect(builderDelDelete.eq).toHaveBeenCalledWith('id', 'equipo-1')
  })

  it('error de FK (23503): muestra el mensaje traducido de mensajeErrorBorrado', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    supabase.encolarFrom({ error: { code: '23503', message: 'fk violation' } })
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(
      await screen.findByText(
        'No se puede borrar "Infantil femenino A" porque todavía tiene entrenamientos, partidos u horarios asociados. Elimina primero esos elementos.'
      )
    ).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })
})
