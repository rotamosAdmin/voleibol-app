import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BotonCerrarSesionAdmin from '@/app/admin/BotonCerrarSesionAdmin'
import { crearSupabaseMock, type SupabaseMock } from './mocks/crearSupabaseMock'

const routerPush = vi.fn()
const routerRefresh = vi.fn()
let supabase: SupabaseMock

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, refresh: routerRefresh }),
}))

vi.mock('@/lib/supabaseClient', () => ({
  crearClienteSupabase: () => supabase,
}))

describe('BotonCerrarSesionAdmin', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    routerPush.mockClear()
    routerRefresh.mockClear()
  })

  it('al hacer clic, cierra sesión y redirige a login', async () => {
    const usuario = userEvent.setup()
    render(<BotonCerrarSesionAdmin />)

    await usuario.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(supabase.auth.signOut).toHaveBeenCalled()
    expect(routerPush).toHaveBeenCalledWith('/login')
  })
})
