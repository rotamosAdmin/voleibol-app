import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FilaEntrenador from '@/app/admin/entrenadores/FilaEntrenador'
import { crearSupabaseMock, type SupabaseMock } from './mocks/crearSupabaseMock'

const routerRefresh = vi.fn()
let supabase: SupabaseMock

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/lib/supabaseClient', () => ({
  crearClienteSupabase: () => supabase,
}))

const ENTRENADOR = {
  id: 'entrenador-1',
  nombre: 'Ana Ruiz',
  email: 'ana.ruiz@email.com',
  activo: true,
}

function renderFila(entrenador = ENTRENADOR) {
  return render(<FilaEntrenador entrenador={entrenador} />)
}

describe('FilaEntrenador', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    routerRefresh.mockClear()
  })

  it('camino feliz: edita el nombre, guarda y refresca', async () => {
    const usuario = userEvent.setup()
    renderFila()
    await usuario.click(screen.getByRole('button', { name: 'Editar nombre' }))

    const input = screen.getByDisplayValue('Ana Ruiz')
    await usuario.clear(input)
    await usuario.type(input, 'Ana Ruiz Gómez')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await screen.findByRole('button', { name: 'Editar nombre' })
    expect(routerRefresh).toHaveBeenCalled()

    const builderDelUpdate = supabase.from.mock.results[0].value
    expect(builderDelUpdate.update).toHaveBeenCalledWith({ nombre: 'Ana Ruiz Gómez' })
    expect(builderDelUpdate.eq).toHaveBeenCalledWith('id', 'entrenador-1')
  })

  it('nombre duplicado (23505): muestra un mensaje específico y no sale de edición', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ error: { code: '23505', message: 'duplicate key' } })
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Editar nombre' }))
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Ya existe otra persona con ese nombre. Elige uno distinto.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('restablecer contraseña: llama a resetPasswordForEmail y muestra el aviso', async () => {
    const usuario = userEvent.setup()
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Restablecer contraseña' }))

    expect(await screen.findByText('Enlace enviado por email.')).toBeInTheDocument()
    expect(supabase.auth.resetPasswordForEmail).toHaveBeenCalledWith(
      'ana.ruiz@email.com',
      expect.objectContaining({ redirectTo: expect.stringContaining('/restablecer-contrasena') })
    )
  })

  it('entrenador activo: el botón dice "Desactivar" y llama a update({ activo: false })', async () => {
    const usuario = userEvent.setup()
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Desactivar' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    const builderDelUpdate = supabase.from.mock.results[0].value
    expect(builderDelUpdate.update).toHaveBeenCalledWith({ activo: false })
    expect(builderDelUpdate.eq).toHaveBeenCalledWith('id', 'entrenador-1')
  })

  it('entrenador inactivo: el botón dice "Reactivar" y llama a update({ activo: true })', async () => {
    const usuario = userEvent.setup()
    renderFila({ ...ENTRENADOR, activo: false })

    await usuario.click(screen.getByRole('button', { name: 'Reactivar' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    const builderDelUpdate = supabase.from.mock.results[0].value
    expect(builderDelUpdate.update).toHaveBeenCalledWith({ activo: true })
  })
})
