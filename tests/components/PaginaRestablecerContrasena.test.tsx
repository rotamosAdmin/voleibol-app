import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioRestablecerContrasena from '@/app/restablecer-contrasena/FormularioRestablecerContrasena'
import { restablecerContrasena } from '@/lib/actions/auth'

// Cubre la issue #121 (fase 2 de la #68), su migración a Server Action en la
// techdebt #118 y su migración a tokens propios en la sub-issue 120.3 (issue
// #179). El punto clave (issue #8) — un enlace sin usar de un perfil ya
// desactivado no debe permitir fijar contraseña nueva — ya no se decide en
// este componente: restablecerContrasena(token, contrasena) (lib/actions/auth.ts)
// resuelve con el mismo mensaje de "enlace caducado" tanto si el perfil está
// inactivo como si el token no es válido; el detalle se prueba en
// tests/lib/authActions.test.ts y tests/lib/tokens.test.ts.
//
// Desde la 120.3 el token viaja en `?token=...` (leído por el Server
// Component app/restablecer-contrasena/page.tsx y pasado como prop), así que
// este componente ya no necesita instanciar crearClienteSupabase() para
// procesar una sesión temporal en el fragmento de la URL.

const routerPush = vi.fn()
const routerRefresh = vi.fn()
const MENSAJE_ENLACE_CADUCADO = /El enlace puede haber caducado/
const TOKEN_DE_PRUEBA = 'token-de-prueba'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, refresh: routerRefresh }),
}))

vi.mock('@/lib/actions/auth', () => ({
  restablecerContrasena: vi.fn(),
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

describe('FormularioRestablecerContrasena', () => {
  beforeEach(() => {
    routerPush.mockClear()
    routerRefresh.mockClear()
    vi.mocked(restablecerContrasena).mockReset()
  })

  it('contraseña de menos de 8 caracteres: muestra el error sin llamar a la Server Action', async () => {
    const usuario = userEvent.setup()
    render(<FormularioRestablecerContrasena token={TOKEN_DE_PRUEBA} />)

    await rellenar(usuario, '1234567', '1234567')

    expect(await screen.findByText('La contraseña debe tener al menos 8 caracteres.')).toBeInTheDocument()
    expect(restablecerContrasena).not.toHaveBeenCalled()
  })

  it('las dos contraseñas no coinciden: muestra el error sin llamar a la Server Action', async () => {
    const usuario = userEvent.setup()
    render(<FormularioRestablecerContrasena token={TOKEN_DE_PRUEBA} />)

    await rellenar(usuario, 'contrasena1', 'contrasena2')

    expect(await screen.findByText('Las dos contraseñas no coinciden.')).toBeInTheDocument()
    expect(restablecerContrasena).not.toHaveBeenCalled()
  })

  it('perfil inactivo: muestra el error de enlace caducado y no navega (issue #8)', async () => {
    const usuario = userEvent.setup()
    vi.mocked(restablecerContrasena).mockResolvedValue({
      ok: false,
      error: 'No se ha podido actualizar la contraseña. El enlace puede haber caducado — solicita uno nuevo desde "¿Has olvidado tu contraseña?".',
    })
    render(<FormularioRestablecerContrasena token={TOKEN_DE_PRUEBA} />)

    await rellenar(usuario, 'contrasena123', 'contrasena123')

    expect(await screen.findByText(MENSAJE_ENLACE_CADUCADO)).toBeInTheDocument()
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('token caducado o ya usado: muestra el mismo mensaje', async () => {
    const usuario = userEvent.setup()
    vi.mocked(restablecerContrasena).mockResolvedValue({
      ok: false,
      error: 'No se ha podido actualizar la contraseña. El enlace puede haber caducado — solicita uno nuevo desde "¿Has olvidado tu contraseña?".',
    })
    render(<FormularioRestablecerContrasena token={TOKEN_DE_PRUEBA} />)

    await rellenar(usuario, 'contrasena123', 'contrasena123')

    expect(await screen.findByText(MENSAJE_ENLACE_CADUCADO)).toBeInTheDocument()
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('camino feliz: navega a "/" pasando el token recibido por prop', async () => {
    const usuario = userEvent.setup()
    vi.mocked(restablecerContrasena).mockResolvedValue({ ok: true })
    render(<FormularioRestablecerContrasena token={TOKEN_DE_PRUEBA} />)

    await rellenar(usuario, 'contrasena123', 'contrasena123')

    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/'))
    expect(restablecerContrasena).toHaveBeenCalledWith(TOKEN_DE_PRUEBA, 'contrasena123')
    expect(routerRefresh).toHaveBeenCalled()
  })
})
