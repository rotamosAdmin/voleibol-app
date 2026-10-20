import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioCambiarContrasenaInicial from '@/app/cambiar-contrasena-inicial/FormularioCambiarContrasenaInicial'
import { cambiarContrasenaInicial } from '@/lib/actions/auth'

vi.mock('@/lib/actions/auth', () => ({
  cambiarContrasenaInicial: vi.fn(),
}))

// Mismo bug que /acuse-privacidad (reportado en la #579): con router.push('/')
// el router del cliente reutilizaba la redirección cacheada de "/" a esta
// pantalla y no salía de aquí. Se navega con una carga completa.
const locationAssign = vi.fn()
vi.mock('@/lib/navegacionCompleta', () => ({ navegarConCargaCompleta: (ruta: string) => locationAssign(ruta) }))

beforeEach(() => {
  locationAssign.mockClear()
  vi.mocked(cambiarContrasenaInicial).mockReset()
})

async function rellenarYGuardar(contrasena: string, confirmar: string) {
  const usuario = userEvent.setup()
  render(<FormularioCambiarContrasenaInicial />)
  await usuario.type(screen.getByLabelText('Contraseña nueva'), contrasena)
  await usuario.type(screen.getByLabelText('Repite la contraseña'), confirmar)
  await usuario.click(screen.getByRole('button', { name: 'Guardar contraseña y entrar' }))
}

describe('FormularioCambiarContrasenaInicial', () => {
  it('al guardar entra en la app con una carga completa de "/"', async () => {
    vi.mocked(cambiarContrasenaInicial).mockResolvedValue({ ok: true })

    await rellenarYGuardar('NuevaClave1!', 'NuevaClave1!')

    expect(cambiarContrasenaInicial).toHaveBeenCalledWith('NuevaClave1!')
    await waitFor(() => expect(locationAssign).toHaveBeenCalledWith('/'))
  })

  it('con error se queda en la pantalla y lo muestra', async () => {
    vi.mocked(cambiarContrasenaInicial).mockResolvedValue({ ok: false, error: 'Error del servidor.' })

    await rellenarYGuardar('NuevaClave1!', 'NuevaClave1!')

    expect(await screen.findByText('Error del servidor.')).toBeInTheDocument()
    expect(locationAssign).not.toHaveBeenCalled()
  })

  it('una contraseña de menos de 8 caracteres no llega al servidor', async () => {
    await rellenarYGuardar('abc1234', 'abc1234')

    expect(await screen.findByText('La contraseña debe tener al menos 8 caracteres.')).toBeInTheDocument()
    expect(cambiarContrasenaInicial).not.toHaveBeenCalled()
  })

  it('si las contraseñas no coinciden no llama al servidor', async () => {
    await rellenarYGuardar('NuevaClave1!', 'Otra1234!')

    expect(await screen.findByText('Las dos contraseñas no coinciden.')).toBeInTheDocument()
    expect(cambiarContrasenaInicial).not.toHaveBeenCalled()
  })
})
