import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PaginaRestablecerContrasena from '@/app/restablecer-contrasena/page'
import { crearSupabaseMock, type SupabaseMock } from './mocks/crearSupabaseMock'

// Cubre la issue #121 (fase 2 de la #68). Además de la validación local
// (longitud, coincidencia), el punto clave (issue #8) es que un enlace sin
// usar de un perfil ya desactivado no debe permitir fijar contraseña nueva.

const routerPush = vi.fn()
const routerRefresh = vi.fn()
let supabase: SupabaseMock

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, refresh: routerRefresh }),
}))

vi.mock('@/lib/supabaseClient', () => ({
  crearClienteSupabase: () => supabase,
}))

function inputs() {
  return screen.getAllByPlaceholderText('••••••••')
}

async function rellenar(usuario: ReturnType<typeof userEvent.setup>, contrasena: string, confirmar: string) {
  const [campoContrasena, campoConfirmar] = inputs()
  await usuario.type(campoContrasena, contrasena)
  await usuario.type(campoConfirmar, confirmar)
  await usuario.click(screen.getByRole('button', { name: 'Guardar contraseña y entrar' }))
}

describe('PaginaRestablecerContrasena', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
    routerPush.mockClear()
    routerRefresh.mockClear()
  })

  it('contraseña de menos de 6 caracteres: muestra el error sin llamar a Supabase', async () => {
    const usuario = userEvent.setup()
    render(<PaginaRestablecerContrasena />)

    await rellenar(usuario, '123', '123')

    expect(await screen.findByText('La contraseña debe tener al menos 6 caracteres.')).toBeInTheDocument()
    expect(supabase.auth.getUser).not.toHaveBeenCalled()
  })

  it('las dos contraseñas no coinciden: muestra el error sin llamar a Supabase', async () => {
    const usuario = userEvent.setup()
    render(<PaginaRestablecerContrasena />)

    await rellenar(usuario, 'contrasena1', 'contrasena2')

    expect(await screen.findByText('Las dos contraseñas no coinciden.')).toBeInTheDocument()
    expect(supabase.auth.getUser).not.toHaveBeenCalled()
  })

  it('perfil inactivo: cierra la sesión, no actualiza la contraseña y muestra el error de enlace caducado (issue #8)', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ data: { activo: false }, error: null })
    render(<PaginaRestablecerContrasena />)

    await rellenar(usuario, 'contrasena123', 'contrasena123')

    expect(await screen.findByText(/El enlace puede haber caducado/)).toBeInTheDocument()
    expect(supabase.auth.signOut).toHaveBeenCalled()
    expect(supabase.auth.updateUser).not.toHaveBeenCalled()
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('error de updateUser (enlace ya usado/caducado): muestra el mismo mensaje', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ data: { activo: true }, error: null })
    supabase.auth.updateUser = vi.fn(() => Promise.resolve({ data: {}, error: { message: 'token expired' } }))
    render(<PaginaRestablecerContrasena />)

    await rellenar(usuario, 'contrasena123', 'contrasena123')

    expect(await screen.findByText(/El enlace puede haber caducado/)).toBeInTheDocument()
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('camino feliz: perfil activo actualiza la contraseña y navega a "/"', async () => {
    const usuario = userEvent.setup()
    supabase.encolarFrom({ data: { activo: true }, error: null })
    render(<PaginaRestablecerContrasena />)

    await rellenar(usuario, 'contrasena123', 'contrasena123')

    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/'))
    expect(supabase.auth.updateUser).toHaveBeenCalledWith({ password: 'contrasena123' })
    expect(routerRefresh).toHaveBeenCalled()
    expect(supabase.auth.signOut).not.toHaveBeenCalled()
  })
})
