import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PaginaRestablecerContrasena from '@/app/restablecer-contrasena/page'
import { restablecerContrasena } from '@/lib/actions/auth'

// Cubre la issue #121 (fase 2 de la #68) y su migración a Server Action en
// la techdebt #118. Además de la validación local (longitud, coincidencia),
// el punto clave (issue #8) — un enlace sin usar de un perfil ya desactivado
// no debe permitir fijar contraseña nueva — ya no se decide en este
// componente: restablecerContrasena() (lib/actions/auth.ts) resuelve con el
// mismo mensaje de "enlace caducado" en ambos casos (perfil inactivo o
// updateUser con error); el detalle se prueba en
// tests/lib/accesoBloqueado.test.ts.
//
// El componente sigue instanciando crearClienteSupabase() en un useEffect
// (bug detectado al probar a mano tras la #118: sin esa instancia, el SDK
// del navegador nunca procesa el token del enlace de recuperación —viaja en
// el fragmento de la URL, invisible para el servidor— y la sesión nunca
// llega a existir; ver comentario en app/restablecer-contrasena/page.tsx) —
// se mockea aquí solo para que no intente crear un cliente real contra
// unas env vars que este proyecto de test no define.

const routerPush = vi.fn()
const routerRefresh = vi.fn()
const MENSAJE_ENLACE_CADUCADO = /El enlace puede haber caducado/

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, refresh: routerRefresh }),
}))

vi.mock('@/lib/supabaseClient', () => ({
  crearClienteSupabase: vi.fn(),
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

describe('PaginaRestablecerContrasena', () => {
  beforeEach(() => {
    routerPush.mockClear()
    routerRefresh.mockClear()
    vi.mocked(restablecerContrasena).mockReset()
  })

  it('contraseña de menos de 6 caracteres: muestra el error sin llamar a la Server Action', async () => {
    const usuario = userEvent.setup()
    render(<PaginaRestablecerContrasena />)

    await rellenar(usuario, '123', '123')

    expect(await screen.findByText('La contraseña debe tener al menos 6 caracteres.')).toBeInTheDocument()
    expect(restablecerContrasena).not.toHaveBeenCalled()
  })

  it('las dos contraseñas no coinciden: muestra el error sin llamar a la Server Action', async () => {
    const usuario = userEvent.setup()
    render(<PaginaRestablecerContrasena />)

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
    render(<PaginaRestablecerContrasena />)

    await rellenar(usuario, 'contrasena123', 'contrasena123')

    expect(await screen.findByText(MENSAJE_ENLACE_CADUCADO)).toBeInTheDocument()
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('error de la Server Action (enlace ya usado/caducado): muestra el mismo mensaje', async () => {
    const usuario = userEvent.setup()
    vi.mocked(restablecerContrasena).mockResolvedValue({
      ok: false,
      error: 'No se ha podido actualizar la contraseña. El enlace puede haber caducado — solicita uno nuevo desde "¿Has olvidado tu contraseña?".',
    })
    render(<PaginaRestablecerContrasena />)

    await rellenar(usuario, 'contrasena123', 'contrasena123')

    expect(await screen.findByText(MENSAJE_ENLACE_CADUCADO)).toBeInTheDocument()
    expect(routerPush).not.toHaveBeenCalled()
  })

  it('camino feliz: navega a "/"', async () => {
    const usuario = userEvent.setup()
    vi.mocked(restablecerContrasena).mockResolvedValue({ ok: true })
    render(<PaginaRestablecerContrasena />)

    await rellenar(usuario, 'contrasena123', 'contrasena123')

    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/'))
    expect(restablecerContrasena).toHaveBeenCalledWith('contrasena123')
    expect(routerRefresh).toHaveBeenCalled()
  })
})
