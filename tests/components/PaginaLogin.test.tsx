import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PaginaLogin from '@/app/login/page'
import { crearSupabaseMock, type SupabaseMock } from './mocks/crearSupabaseMock'

// Cubre la issue #121 (fase 2 de la #68). El comportamiento clave a probar
// es el bloqueo de perfiles inactivos (issue #8): debe ser indistinguible de
// unas credenciales incorrectas, sin ninguna pista del motivo real.

const routerPush = vi.fn()
const routerRefresh = vi.fn()
let supabase: SupabaseMock

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, refresh: routerRefresh }),
}))

vi.mock('@/lib/supabaseClient', () => ({
  crearClienteSupabase: () => supabase,
}))

async function rellenarYEnviar(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.type(screen.getByPlaceholderText('nombre@club.com'), 'entrenador@club.com')
  await usuario.type(screen.getByPlaceholderText('••••••••'), 'contrasena123')
  await usuario.click(screen.getByRole('button', { name: 'Entrar' }))
}

describe('PaginaLogin', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    routerPush.mockClear()
    routerRefresh.mockClear()
  })

  it('credenciales incorrectas: muestra el error y no navega', async () => {
    const usuario = userEvent.setup()
    supabase.auth.signInWithPassword = vi.fn(() =>
      Promise.resolve({ data: {}, error: { message: 'Invalid login credentials' } })
    )
    render(<PaginaLogin />)

    await rellenarYEnviar(usuario)

    expect(await screen.findByText('Email o contraseña incorrectos.')).toBeInTheDocument()
    expect(routerPush).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('perfil inactivo: audita el intento, cierra la sesión y muestra el mismo mensaje que credenciales incorrectas (issue #8)', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ data: { activo: false }, error: null })
    render(<PaginaLogin />)

    await rellenarYEnviar(usuario)

    expect(await screen.findByText('Email o contraseña incorrectos.')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith('/api/auth/registrar-intento-login-bloqueado', { method: 'POST' })
    expect(supabase.auth.signOut).toHaveBeenCalled()
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('camino feliz: perfil activo navega a "/"', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ data: { activo: true }, error: null })
    render(<PaginaLogin />)

    await rellenarYEnviar(usuario)

    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/'))
    expect(routerRefresh).toHaveBeenCalled()
    expect(supabase.auth.signOut).not.toHaveBeenCalled()
  })
})
