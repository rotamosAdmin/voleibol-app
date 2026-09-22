import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { ComponentProps } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FilaEquipo from '@/app/admin/temporadas/[id]/equipos/FilaEquipo'
import { actualizarEquipo, borrarEquipo } from '@/app/admin/temporadas/[id]/equipos/actions'

// Migrado a Server Action en la techdebt #118: el componente llama a
// actualizarEquipo()/borrarEquipo() (app/admin/temporadas/[id]/equipos/actions.ts) en vez
// de al SDK de Supabase directamente.

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/admin/temporadas/[id]/equipos/actions', () => ({
  actualizarEquipo: vi.fn(),
  borrarEquipo: vi.fn(),
}))

type Equipo = ComponentProps<typeof FilaEquipo>['equipo']

const EQUIPO: Equipo = {
  id: 'equipo-1',
  nombre: 'Infantil femenino A',
  tipo_liga: 'federado',
  categoria: 'infantil',
  genero: 'femenino',
  entrenador_principal: { nombre: 'Marta Ruiz' },
  entrenador_secundario: null,
}

function renderFila(equipo = EQUIPO) {
  return render(<FilaEquipo equipo={equipo} temporadaId="t1" />)
}

describe('FilaEquipo — vista normal', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(actualizarEquipo).mockReset()
    vi.mocked(borrarEquipo).mockReset()
  })

  it('muestra nombre, clasificación y entrenador principal', () => {
    renderFila()

    expect(screen.getByRole('link', { name: 'Infantil femenino A' })).toHaveAttribute('href', '/admin/temporadas/t1/equipos/equipo-1')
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
    routerRefresh.mockClear()
    vi.mocked(actualizarEquipo).mockReset()
    vi.mocked(borrarEquipo).mockReset()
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
    expect(actualizarEquipo).not.toHaveBeenCalled()
  })

  it('camino feliz: guarda con el nombre recortado, sale de edición y refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarEquipo).mockResolvedValue({ ok: true })
    renderFila()
    await usuario.click(screen.getByRole('button', { name: 'Editar' }))

    const input = screen.getByDisplayValue('Infantil femenino A')
    await usuario.clear(input)
    await usuario.type(input, '  Infantil femenino B  ')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await screen.findByRole('button', { name: 'Editar' })
    expect(routerRefresh).toHaveBeenCalled()
    expect(actualizarEquipo).toHaveBeenCalledWith('equipo-1', '  Infantil femenino B  ', 'federado', 'infantil', 'femenino')
  })

  it('nombre duplicado (23505): muestra un mensaje específico y no sale de edición', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarEquipo).mockResolvedValue({
      ok: false,
      error: 'Ya existe otro equipo con ese nombre. Elige uno distinto.',
    })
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
    expect(actualizarEquipo).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })
})

describe('FilaEquipo — borrar', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(actualizarEquipo).mockReset()
    vi.mocked(borrarEquipo).mockReset()
  })

  it('sin confirmar, no borra', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => false))
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(borrarEquipo).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('confirmado, borra el equipo y refresca', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    vi.mocked(borrarEquipo).mockResolvedValue({ ok: true })
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Borrar' }))

    expect(confirm).toHaveBeenCalledWith('¿Borrar el equipo "Infantil femenino A"? Esta acción no se puede deshacer.')
    await screen.findByRole('button', { name: 'Borrar' })
    expect(routerRefresh).toHaveBeenCalled()
    expect(borrarEquipo).toHaveBeenCalledWith('equipo-1', 'Infantil femenino A')
  })

  it('error de FK (23503): muestra el mensaje traducido que devuelve la Server Action', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => true))
    vi.mocked(borrarEquipo).mockResolvedValue({
      ok: false,
      error:
        'No se puede borrar "Infantil femenino A" porque todavía tiene entrenamientos, partidos u horarios asociados. Elimina primero esos elementos.',
    })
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
