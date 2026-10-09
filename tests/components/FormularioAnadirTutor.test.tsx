import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioAnadirTutor from '@/app/admin/personas/familias/[id]/FormularioAnadirTutor'

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

// Feature #647: un tutor nuevo sin email muestra su contraseña temporal una
// sola vez antes de cerrar; con email, se cierra directamente.

describe('FormularioAnadirTutor', () => {
  it('tutor nuevo solo con usuario: muestra la contraseña temporal y cierra con "Cerrar"', async () => {
    const usuario = userEvent.setup()
    const onCerrar = vi.fn()
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, contrasenaTemporal: 'abcDEF234xyz' }),
    } as Response)
    render(<FormularioAnadirTutor familiaId="fam-1" personasVinculables={[]} onCerrar={onCerrar} />)

    await usuario.type(screen.getByPlaceholderText('Antonio López'), 'Antonio López')
    await usuario.click(screen.getByRole('button', { name: 'Usuario' }))
    await usuario.type(screen.getByPlaceholderText('ana.ruiz'), 'antonio.lopez')
    await usuario.click(screen.getByRole('button', { name: 'Invitar tutor' }))

    expect(await screen.findByTestId('contrasena-temporal')).toHaveTextContent('abcDEF234xyz')
    expect(routerRefresh).toHaveBeenCalled()
    expect(onCerrar).not.toHaveBeenCalled()

    await usuario.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })

  it('tutor nuevo con email: cierra sin mostrar contraseña', async () => {
    const usuario = userEvent.setup()
    const onCerrar = vi.fn()
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, contrasenaTemporal: null }),
    } as Response)
    render(<FormularioAnadirTutor familiaId="fam-1" personasVinculables={[]} onCerrar={onCerrar} />)

    await usuario.type(screen.getByPlaceholderText('Antonio López'), 'Antonio López')
    await usuario.type(screen.getByPlaceholderText('ana.ruiz@email.com'), 'antonio@email.com')
    await usuario.click(screen.getByRole('button', { name: 'Invitar tutor' }))

    await vi.waitFor(() => expect(onCerrar).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId('contrasena-temporal')).not.toBeInTheDocument()
  })
})
