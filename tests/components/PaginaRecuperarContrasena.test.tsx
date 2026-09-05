import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PaginaRecuperarContrasena from '@/app/recuperar-contrasena/page'
import { crearSupabaseMock, type SupabaseMock } from './mocks/crearSupabaseMock'

// Cubre la issue #121 (fase 2 de la #68). El punto clave (issue #8): el
// mensaje de éxito en pantalla debe ser idéntico tanto si el email está
// bloqueado como si no, para no revelar si una cuenta existe/está activa.

let supabase: SupabaseMock

vi.mock('@/lib/supabaseClient', () => ({
  crearClienteSupabase: () => supabase,
}))

const MENSAJE_EXITO = /te hemos enviado un enlace/

async function rellenarYEnviar(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.type(screen.getByPlaceholderText('nombre@club.com'), 'entrenador@club.com')
  await usuario.click(screen.getByRole('button', { name: 'Enviar enlace' }))
}

describe('PaginaRecuperarContrasena', () => {
  beforeEach(() => {
    supabase = crearSupabaseMock()
  })

  it('email no bloqueado: llama a resetPasswordForEmail y muestra el mensaje de éxito', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({ json: async () => ({ bloqueado: false }) } as Response)
    render(<PaginaRecuperarContrasena />)

    await rellenarYEnviar(usuario)

    expect(await screen.findByText(MENSAJE_EXITO)).toBeInTheDocument()
    expect(supabase.auth.resetPasswordForEmail).toHaveBeenCalledWith(
      'entrenador@club.com',
      expect.objectContaining({ redirectTo: expect.stringContaining('/restablecer-contrasena') })
    )
  })

  it('email bloqueado (perfil inactivo): no envía el correo pero muestra el mismo mensaje de éxito (issue #8)', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({ json: async () => ({ bloqueado: true }) } as Response)
    render(<PaginaRecuperarContrasena />)

    await rellenarYEnviar(usuario)

    expect(await screen.findByText(MENSAJE_EXITO)).toBeInTheDocument()
    expect(supabase.auth.resetPasswordForEmail).not.toHaveBeenCalled()
  })

  it('si /api/auth/comprobar-acceso falla (red), se trata como no bloqueado y se envía igualmente', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockRejectedValueOnce(new Error('network error'))
    render(<PaginaRecuperarContrasena />)

    await rellenarYEnviar(usuario)

    expect(await screen.findByText(MENSAJE_EXITO)).toBeInTheDocument()
    expect(supabase.auth.resetPasswordForEmail).toHaveBeenCalled()
  })
})
