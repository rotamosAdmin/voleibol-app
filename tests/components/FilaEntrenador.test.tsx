import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FilaEntrenador from '@/app/admin/entrenadores/FilaEntrenador'
import {
  actualizarNombreEntrenador,
  alternarActivoEntrenador,
  enviarEnlaceRestablecerContrasena,
} from '@/app/admin/entrenadores/actions'

// Migrado a Server Action en la techdebt #118: el componente llama a
// actualizarNombreEntrenador()/alternarActivoEntrenador()/
// enviarEnlaceRestablecerContrasena() (app/admin/entrenadores/actions.ts)
// en vez de al SDK de Supabase directamente.

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/admin/entrenadores/actions', () => ({
  actualizarNombreEntrenador: vi.fn(),
  alternarActivoEntrenador: vi.fn(),
  enviarEnlaceRestablecerContrasena: vi.fn(),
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
    routerRefresh.mockClear()
    vi.mocked(actualizarNombreEntrenador).mockReset()
    vi.mocked(alternarActivoEntrenador).mockReset()
    vi.mocked(enviarEnlaceRestablecerContrasena).mockReset()
  })

  it('camino feliz: edita el nombre, guarda y refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarNombreEntrenador).mockResolvedValue({ ok: true })
    renderFila()
    await usuario.click(screen.getByRole('button', { name: 'Editar nombre' }))

    const input = screen.getByDisplayValue('Ana Ruiz')
    await usuario.clear(input)
    await usuario.type(input, 'Ana Ruiz Gómez')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await screen.findByRole('button', { name: 'Editar nombre' })
    expect(routerRefresh).toHaveBeenCalled()
    expect(actualizarNombreEntrenador).toHaveBeenCalledWith('entrenador-1', 'Ana Ruiz Gómez')
  })

  it('nombre duplicado (23505): muestra el mensaje específico que devuelve la Server Action', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarNombreEntrenador).mockResolvedValue({
      ok: false,
      error: 'Ya existe otra persona con ese nombre. Elige uno distinto.',
    })
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Editar nombre' }))
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Ya existe otra persona con ese nombre. Elige uno distinto.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('restablecer contraseña: llama a la Server Action y muestra el aviso', async () => {
    const usuario = userEvent.setup()
    vi.mocked(enviarEnlaceRestablecerContrasena).mockResolvedValue({ ok: true })
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Restablecer contraseña' }))

    expect(await screen.findByText('Enlace enviado por email.')).toBeInTheDocument()
    expect(enviarEnlaceRestablecerContrasena).toHaveBeenCalledWith('ana.ruiz@email.com')
  })

  it('restablecer contraseña: si la Server Action falla, muestra el error', async () => {
    const usuario = userEvent.setup()
    vi.mocked(enviarEnlaceRestablecerContrasena).mockResolvedValue({
      ok: false,
      error: 'No se ha podido enviar el enlace: fallo de red',
    })
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Restablecer contraseña' }))

    expect(await screen.findByText('No se ha podido enviar el enlace: fallo de red')).toBeInTheDocument()
  })

  it('entrenador activo: el botón dice "Desactivar" y llama con activo: false', async () => {
    const usuario = userEvent.setup()
    vi.mocked(alternarActivoEntrenador).mockResolvedValue({ ok: true })
    renderFila()

    await usuario.click(screen.getByRole('button', { name: 'Desactivar' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(alternarActivoEntrenador).toHaveBeenCalledWith('entrenador-1', false)
  })

  it('entrenador inactivo: el botón dice "Reactivar" y llama con activo: true', async () => {
    const usuario = userEvent.setup()
    vi.mocked(alternarActivoEntrenador).mockResolvedValue({ ok: true })
    renderFila({ ...ENTRENADOR, activo: false })

    await usuario.click(screen.getByRole('button', { name: 'Reactivar' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(alternarActivoEntrenador).toHaveBeenCalledWith('entrenador-1', true)
  })
})
