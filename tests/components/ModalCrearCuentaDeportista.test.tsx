import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ModalCrearCuentaDeportista from '@/app/admin/personas/deportistas/[id]/ModalCrearCuentaDeportista'

// Feature #647: una cuenta creada sin email muestra su contraseña temporal
// una sola vez antes de cerrar; con email, se cierra directamente.

describe('ModalCrearCuentaDeportista', () => {
  it('solo con usuario: muestra la contraseña temporal y no avisa de la creación hasta cerrar', async () => {
    const usuario = userEvent.setup()
    const onCreada = vi.fn()
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, contrasenaTemporal: 'abcDEF234xyz' }),
    } as Response)
    render(<ModalCrearCuentaDeportista personaId="per-1" onCerrar={vi.fn()} onCreada={onCreada} />)

    await usuario.click(screen.getByRole('button', { name: 'Usuario' }))
    await usuario.type(screen.getByPlaceholderText('ana.ruiz'), 'ana.ruiz')
    await usuario.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByTestId('contrasena-temporal')).toHaveTextContent('abcDEF234xyz')
    expect(onCreada).not.toHaveBeenCalled()

    await usuario.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(onCreada).toHaveBeenCalledTimes(1)
  })

  it('con email: avisa de la creación sin mostrar contraseña', async () => {
    const usuario = userEvent.setup()
    const onCreada = vi.fn()
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, contrasenaTemporal: null }),
    } as Response)
    render(<ModalCrearCuentaDeportista personaId="per-1" onCerrar={vi.fn()} onCreada={onCreada} />)

    await usuario.type(screen.getByPlaceholderText('ana.ruiz@email.com'), 'ana@email.com')
    await usuario.click(screen.getByRole('button', { name: 'Invitar deportista' }))

    await vi.waitFor(() => expect(onCreada).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId('contrasena-temporal')).not.toBeInTheDocument()
  })
})
