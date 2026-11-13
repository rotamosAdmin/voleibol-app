import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import MiCuenta from '@/components/cuenta/MiCuenta'
import type { CuentaPropia } from '@/lib/cuentaPropia'

// Feature #723: "Mi cuenta" de cualquier rol — misma cuenta propia que
// Ajustes › Administrador, sin el equipo de administración.

const routerRefresh = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh, push: vi.fn() }),
}))

const guardarDatosCuentaPropia = vi.fn()
const enviarEnlaceCambioContrasena = vi.fn()
const cerrarOtrasSesionesCuentaPropia = vi.fn()
vi.mock('@/lib/actions/cuentaPropia', () => ({
  guardarDatosCuentaPropia: (entrada: unknown) => guardarDatosCuentaPropia(entrada),
  enviarEnlaceCambioContrasena: () => enviarEnlaceCambioContrasena(),
  cerrarOtrasSesionesCuentaPropia: () => cerrarOtrasSesionesCuentaPropia(),
}))

function cuenta(datos: Partial<CuentaPropia> = {}): CuentaPropia {
  return {
    personaId: 'p',
    nombre: 'Lucía Ruiz',
    nombrePila: 'Lucía',
    primerApellido: 'Ruiz',
    segundoApellido: null,
    roles: ['Deportista'],
    tieneCuenta: true,
    email: 'lucia@club.test',
    username: 'lucia.ruiz',
    tieneContrasena: true,
    tieneGoogle: false,
    tieneSegundoFactor: false,
    tieneEmailRecuperacion: true,
    privilegios: { puede: [], noPuede: ['Entrar en Administración'] },
    telefono: null,
    emailContacto: null,
    direccion: null,
    emailPendiente: null,
    segundoFactor: { activo: false, obligatorio: false, codigosRestantes: 0 },
    ...datos,
  }
}

const resumen = () => screen.getByRole('complementary', { name: 'Resumen' })

beforeEach(() => {
  guardarDatosCuentaPropia.mockReset()
  enviarEnlaceCambioContrasena.mockReset()
  cerrarOtrasSesionesCuentaPropia.mockReset()
  routerRefresh.mockReset()
})

describe('MiCuenta', () => {
  it('muestra sus datos editables, el resumen con privilegios y nada del equipo de administración', () => {
    render(<MiCuenta verNoPuede={false} cuenta={cuenta()} />)

    expect(screen.getByRole('heading', { name: 'Mi cuenta' })).toBeInTheDocument()
    expect(screen.getByLabelText(/^Nombre/)).toHaveValue('Lucía')
    expect(screen.getByLabelText('Correo electrónico')).toHaveValue('lucia@club.test')
    expect(screen.getByText(/se recalcula si cambias el nombre/)).toBeInTheDocument()
    expect(within(resumen()).getByText('Resumen de tu cuenta')).toBeInTheDocument()
    expect(within(resumen()).getByText('Tu cuenta no gestiona nada del club: consultas tu propia información.')).toBeInTheDocument()
    // Lo que no puede hacer solo lo ve el administrador.
    expect(within(resumen()).queryByRole('list', { name: 'No puede' })).not.toBeInTheDocument()
    expect(screen.queryByText('Equipo de administración')).not.toBeInTheDocument()
    expect(screen.queryByText('En futuras versiones')).not.toBeInTheDocument()
  })

  it('el administrador ve también lo que su cuenta no puede hacer', () => {
    render(
      <MiCuenta
        verNoPuede
        cuenta={cuenta({ roles: ['Administrador'], privilegios: { puede: ['Entrar en Administración'], noPuede: ['Vista de entrenador'] } })}
      />
    )
    expect(within(resumen()).getByRole('list', { name: 'Puede' })).toHaveTextContent('Entrar en Administración')
    expect(within(resumen()).getByRole('list', { name: 'No puede' })).toHaveTextContent('Vista de entrenador')
  })

  it('un entrenador ve solo lo que sí puede hacer', () => {
    render(
      <MiCuenta
        verNoPuede={false}
        cuenta={cuenta({ roles: ['Entrenador'], privilegios: { puede: ['Vista de entrenador'], noPuede: ['Entrar en Administración'] } })}
      />
    )
    expect(within(resumen()).getByRole('list', { name: 'Puede' })).toHaveTextContent('Vista de entrenador')
    expect(within(resumen()).queryByRole('list', { name: 'No puede' })).not.toBeInTheDocument()
    expect(within(resumen()).queryByText('Entrar en Administración')).not.toBeInTheDocument()
  })

  it('con solo Google no aparece "Cambiar contraseña"', () => {
    render(<MiCuenta verNoPuede={false} cuenta={cuenta({ tieneContrasena: false, tieneGoogle: true })} />)
    expect(screen.queryByRole('button', { name: /Cambiar contraseña/ })).not.toBeInTheDocument()
  })

  it('sin ningún correo, "Cambiar contraseña" aparece deshabilitado con el motivo', () => {
    render(<MiCuenta verNoPuede={false} cuenta={cuenta({ email: null, tieneEmailRecuperacion: false })} />)
    expect(screen.getByRole('button', { name: /Cambiar contraseña/ })).toBeDisabled()
    expect(screen.getByText('Añade un correo a tu cuenta para poder recibir el enlace.')).toBeInTheDocument()
  })

  it('guarda y avisa de que el correo nuevo queda pendiente de aprobar desde el actual (feature #1084)', async () => {
    const usuario = userEvent.setup()
    guardarDatosCuentaPropia.mockResolvedValue({ ok: true, emailPendiente: 'nuevo@club.test' })
    render(<MiCuenta verNoPuede={false} cuenta={cuenta()} />)

    const email = screen.getByLabelText('Correo electrónico')
    await usuario.clear(email)
    await usuario.type(email, 'nuevo@club.test')
    expect(screen.getByText('Tienes cambios sin guardar.')).toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: /Guardar cambios/ }))

    expect(guardarDatosCuentaPropia).toHaveBeenCalledWith({
      nombre: 'Lucía',
      primerApellido: 'Ruiz',
      segundoApellido: '',
      email: 'nuevo@club.test',
    })
    expect(screen.getByText(/pendiente de aprobar/)).toHaveTextContent('nuevo@club.test')
  })

  // Feature #1057: «Cerrar las demás sesiones», con o sin contraseña local.
  it('"Cerrar las demás sesiones" pide confirmación y dice cuántas ha cerrado', async () => {
    const usuario = userEvent.setup()
    cerrarOtrasSesionesCuentaPropia.mockResolvedValue({ ok: true, cerradas: 2 })
    render(<MiCuenta verNoPuede={false} cuenta={cuenta()} />)

    await usuario.click(screen.getByRole('button', { name: /Cerrar las demás sesiones/ }))
    expect(cerrarOtrasSesionesCuentaPropia).not.toHaveBeenCalled()

    const modal = screen.getByRole('dialog', { name: 'Cerrar las demás sesiones' })
    await usuario.click(within(modal).getByRole('button', { name: 'Cerrar sesiones' }))

    expect(cerrarOtrasSesionesCuentaPropia).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Se han cerrado 2 sesiones en otros dispositivos.')
  })

  it('cancelar la confirmación no cierra ninguna sesión', async () => {
    const usuario = userEvent.setup()
    render(<MiCuenta verNoPuede={false} cuenta={cuenta()} />)

    await usuario.click(screen.getByRole('button', { name: /Cerrar las demás sesiones/ }))
    await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }))

    expect(cerrarOtrasSesionesCuentaPropia).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it.each([
    [0, 'No tenías sesiones abiertas en otros dispositivos.'],
    [1, 'Se ha cerrado 1 sesión en otros dispositivos.'],
  ])('con %i sesiones cerradas lo dice en singular o con ninguna', async (cerradas, texto) => {
    const usuario = userEvent.setup()
    cerrarOtrasSesionesCuentaPropia.mockResolvedValue({ ok: true, cerradas })
    render(<MiCuenta verNoPuede={false} cuenta={cuenta()} />)

    await usuario.click(screen.getByRole('button', { name: /Cerrar las demás sesiones/ }))
    await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cerrar sesiones' }))

    expect(await screen.findByRole('status')).toHaveTextContent(texto)
  })

  it('si falla, el error sale en el propio modal, que sigue abierto', async () => {
    const usuario = userEvent.setup()
    cerrarOtrasSesionesCuentaPropia.mockResolvedValue({ ok: false, error: 'No se han podido cerrar las sesiones. Inténtalo de nuevo.' })
    render(<MiCuenta verNoPuede={false} cuenta={cuenta()} />)

    await usuario.click(screen.getByRole('button', { name: /Cerrar las demás sesiones/ }))
    const modal = screen.getByRole('dialog')
    await usuario.click(within(modal).getByRole('button', { name: 'Cerrar sesiones' }))

    expect(await within(modal).findByRole('alert')).toHaveTextContent('No se han podido cerrar las sesiones')
  })

  it('con solo Google también se puede cerrar las demás sesiones', () => {
    render(<MiCuenta verNoPuede={false} cuenta={cuenta({ tieneContrasena: false, tieneGoogle: true })} />)
    expect(screen.getByRole('button', { name: /Cerrar las demás sesiones/ })).toBeEnabled()
  })

  it('"Descartar cambios" vuelve a lo guardado', async () => {
    const usuario = userEvent.setup()
    render(<MiCuenta verNoPuede={false} cuenta={cuenta()} />)

    const nombre = screen.getByLabelText(/^Nombre/)
    await usuario.clear(nombre)
    await usuario.type(nombre, 'Otra')
    await usuario.click(screen.getByRole('button', { name: /Descartar cambios/ }))

    expect(nombre).toHaveValue('Lucía')
    expect(screen.getByRole('button', { name: /Guardar cambios/ })).toBeDisabled()
  })
})
