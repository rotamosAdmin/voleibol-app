import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioRecuperarContrasena from '@/app/recuperar-contrasena/FormularioRecuperarContrasena'
import { solicitarRecuperacion } from '@/lib/actions/auth'

// Cubre la issue #121 (fase 2 de la #68) y su migración a Server Action en
// la techdebt #118. El punto clave (issue #8) — el mensaje de éxito debe ser
// idéntico tanto si el email está bloqueado como si no — ya no se decide en
// este componente: solicitarRecuperacion() (lib/actions/auth.ts) no
// devuelve nada y el componente muestra el mismo mensaje siempre que la
// llamada termine (con o sin error); el detalle de si se ha bloqueado o no
// se prueba en tests/lib/accesoBloqueado.test.ts.

vi.mock('@/lib/actions/auth', () => ({
  solicitarRecuperacion: vi.fn(),
}))

const MENSAJE_EXITO = /hemos enviado un enlace/

async function rellenarYEnviar(usuario: ReturnType<typeof userEvent.setup>, identificador = 'entrenador@club.com') {
  await usuario.type(screen.getByLabelText('Correo electrónico o nombre de usuario'), identificador)
  await usuario.click(screen.getByRole('button', { name: 'Enviar enlace' }))
}

describe('PaginaRecuperarContrasena', () => {
  beforeEach(() => {
    vi.mocked(solicitarRecuperacion).mockReset()
  })

  it('llama a solicitarRecuperacion con el email y muestra el mensaje de éxito', async () => {
    const usuario = userEvent.setup()
    vi.mocked(solicitarRecuperacion).mockResolvedValue(undefined)
    render(<FormularioRecuperarContrasena />)

    await rellenarYEnviar(usuario)

    expect(await screen.findByText(MENSAJE_EXITO)).toBeInTheDocument()
    expect(solicitarRecuperacion).toHaveBeenCalledWith('entrenador@club.com')
  })

  // Feature #646: un único campo para email o nombre de usuario, como el login.
  it('acepta un nombre de usuario y avisa de que, sin email, el club se pondrá en contacto', async () => {
    const usuario = userEvent.setup()
    vi.mocked(solicitarRecuperacion).mockResolvedValue(undefined)
    render(<FormularioRecuperarContrasena />)

    await rellenarYEnviar(usuario, 'lucia.garcia')

    expect(solicitarRecuperacion).toHaveBeenCalledWith('lucia.garcia')
    expect(await screen.findByText(/el club se pondrá en\s+contacto contigo/)).toBeInTheDocument()
  })

  it('si la Server Action falla (p. ej. error de red), muestra igualmente el mismo mensaje de éxito', async () => {
    const usuario = userEvent.setup()
    vi.mocked(solicitarRecuperacion).mockRejectedValue(new Error('network error'))
    render(<FormularioRecuperarContrasena />)

    await rellenarYEnviar(usuario)

    expect(await screen.findByText(MENSAJE_EXITO)).toBeInTheDocument()
  })
})
