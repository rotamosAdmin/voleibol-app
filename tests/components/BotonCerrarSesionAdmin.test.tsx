import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BotonCerrarSesionAdmin from '@/app/admin/BotonCerrarSesionAdmin'
import { cerrarSesion } from '@/lib/actions/auth'

const routerPush = vi.fn()
const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, refresh: routerRefresh }),
}))

vi.mock('@/lib/actions/auth', () => ({
  cerrarSesion: vi.fn(),
}))

describe('BotonCerrarSesionAdmin', () => {
  beforeEach(() => {
    routerPush.mockClear()
    routerRefresh.mockClear()
    vi.mocked(cerrarSesion).mockReset().mockResolvedValue(undefined)
  })

  it('al hacer clic, cierra sesión y redirige a login', async () => {
    const usuario = userEvent.setup()
    render(<BotonCerrarSesionAdmin />)

    await usuario.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(cerrarSesion).toHaveBeenCalled()
    expect(routerPush).toHaveBeenCalledWith('/login')
  })
})
