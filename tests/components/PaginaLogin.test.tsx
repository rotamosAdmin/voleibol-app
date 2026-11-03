import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioLogin from '@/app/login/FormularioLogin'
import { iniciarSesion } from '@/lib/actions/auth'

// Cubre la issue #121 (fase 2 de la #68) y su migración a Server Action en
// la techdebt #118. El comportamiento clave (issue #8) — perfil inactivo
// indistinguible de credenciales incorrectas — ya no se decide en este
// componente: iniciarSesion() (lib/actions/auth.ts) resuelve siempre con el
// mismo mensaje genérico en ambos casos, y es lo único que este test puede
// observar; el detalle de que además audite el intento y cierre la sesión
// se prueba en tests/lib/accesoBloqueado.test.ts.

const routerPush = vi.fn()
const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, refresh: routerRefresh }),
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock('@/lib/actions/auth', () => ({
  iniciarSesion: vi.fn(),
}))

async function rellenarYEnviar(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.type(screen.getByPlaceholderText('tu@correo.com'), 'entrenador@club.com')
  await usuario.type(screen.getByPlaceholderText('••••••••'), 'contrasena123')
  await usuario.click(screen.getByRole('button', { name: 'Entrar' }))
}

describe('PaginaLogin', () => {
  beforeEach(() => {
    routerPush.mockClear()
    routerRefresh.mockClear()
    vi.mocked(iniciarSesion).mockReset()
  })

  it('credenciales incorrectas: muestra el error y no navega', async () => {
    const usuario = userEvent.setup()
    vi.mocked(iniciarSesion).mockResolvedValue({ ok: false, error: 'Email o contraseña incorrectos.' })
    render(<FormularioLogin />)

    await rellenarYEnviar(usuario)

    expect(await screen.findByText('Email o contraseña incorrectos.')).toBeInTheDocument()
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('perfil inactivo: muestra el mismo mensaje genérico que credenciales incorrectas (issue #8)', async () => {
    const usuario = userEvent.setup()
    vi.mocked(iniciarSesion).mockResolvedValue({ ok: false, error: 'Email o contraseña incorrectos.' })
    render(<FormularioLogin />)

    await rellenarYEnviar(usuario)

    expect(await screen.findByText('Email o contraseña incorrectos.')).toBeInTheDocument()
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('camino feliz: navega a "/"', async () => {
    const usuario = userEvent.setup()
    vi.mocked(iniciarSesion).mockResolvedValue({ ok: true })
    render(<FormularioLogin />)

    await rellenarYEnviar(usuario)

    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/'))
    expect(routerRefresh).toHaveBeenCalled()
  })
})

describe('PaginaLogin con la verificación en dos pasos (techdebt #1056)', () => {
  beforeEach(() => {
    routerPush.mockClear()
    vi.mocked(iniciarSesion).mockReset()
  })

  it('la contraseña vale pero falta el código: va a /verificar-codigo', async () => {
    const usuario = userEvent.setup()
    vi.mocked(iniciarSesion).mockResolvedValue({ ok: true, segundoFactor: true })
    render(<FormularioLogin />)

    await rellenarYEnviar(usuario)

    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/verificar-codigo'))
  })
})
