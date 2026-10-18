import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ModalCrearCuentaDeportista from '@/app/admin/personas/deportistas/[id]/ModalCrearCuentaDeportista'

// Feature #647: una cuenta creada sin email muestra su contraseña temporal
// una sola vez antes de cerrar; con email, se cierra directamente.

describe('ModalCrearCuentaDeportista', () => {
  // Feature #144: sin campo de usuario — lo genera la app y se muestra aquí.
  it('sin email: muestra el usuario y la contraseña temporal, y no avisa de la creación hasta cerrar', async () => {
    const usuario = userEvent.setup()
    const onCreada = vi.fn()
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, username: 'ana.rui', contrasenaTemporal: 'abcDEF234xyz' }),
    } as Response)
    render(<ModalCrearCuentaDeportista personaId="per-1" onCerrar={vi.fn()} onCreada={onCreada} />)

    expect(screen.queryByLabelText('Nombre de usuario')).not.toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByTestId('contrasena-temporal')).toHaveTextContent('abcDEF234xyz')
    expect(screen.getByText(/Cuenta creada con el usuario ana\.rui\./)).toBeInTheDocument()
    expect(onCreada).not.toHaveBeenCalled()

    await usuario.click(screen.getAllByRole('button', { name: 'Cerrar' }).at(-1)!)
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

    await usuario.type(screen.getByLabelText('Email'), 'ana@email.com')
    await usuario.click(screen.getByRole('button', { name: 'Invitar deportista' }))

    await vi.waitFor(() => expect(onCreada).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId('contrasena-temporal')).not.toBeInTheDocument()
  })
})
