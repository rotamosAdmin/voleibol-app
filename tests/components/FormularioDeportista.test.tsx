import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioDeportista from '@/app/admin/personas/FormularioDeportista'

// Feature #579: fecha de nacimiento (año o fecha completa) y cuenta
// opcional, imposible para un menor de 14. Feature #622: la fecha es
// opcional; sin ella, "Ha cumplido 14 años" decide si admite cuenta.

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

function cuerpoEnviado() {
  return JSON.parse((vi.mocked(fetch).mock.calls[0][1] as RequestInit).body as string)
}

describe('FormularioDeportista', () => {
  it('da de alta sin fecha de nacimiento y sin cuenta', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true }) } as Response)
    render(<FormularioDeportista />)

    await usuario.type(screen.getByPlaceholderText('Ana Ruiz'), 'Ana Ruiz')
    expect(screen.getByRole('checkbox', { name: 'Crear cuenta de acceso' })).toBeDisabled()
    await usuario.click(screen.getByRole('button', { name: 'Dar de alta' }))

    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(cuerpoEnviado()).toMatchObject({ fechaNacimiento: '', mayorDe14SinFecha: false, crearCuenta: false })
  })

  it('sin fecha, "Ha cumplido 14 años" permite crear cuenta', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true }) } as Response)
    render(<FormularioDeportista />)

    await usuario.type(screen.getByPlaceholderText('Ana Ruiz'), 'Ana Ruiz')
    await usuario.click(screen.getByRole('checkbox', { name: 'Ha cumplido 14 años' }))
    await usuario.click(screen.getByRole('checkbox', { name: 'Crear cuenta de acceso' }))
    await usuario.type(screen.getByPlaceholderText('ana.ruiz@email.com'), 'ana.ruiz@email.com')
    await usuario.click(screen.getByRole('button', { name: 'Invitar deportista' }))

    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(cuerpoEnviado()).toMatchObject({ fechaNacimiento: '', mayorDe14SinFecha: true, crearCuenta: true })
  })

  it('con fecha no aparece "Ha cumplido 14 años"', async () => {
    const usuario = userEvent.setup()
    render(<FormularioDeportista />)

    await usuario.type(screen.getByLabelText('Fecha de nacimiento'), '2015')

    expect(screen.queryByRole('checkbox', { name: 'Ha cumplido 14 años' })).not.toBeInTheDocument()
  })

  it('un menor de 14 no puede marcar "Crear cuenta de acceso"', async () => {
    const usuario = userEvent.setup()
    render(<FormularioDeportista />)

    await usuario.type(screen.getByLabelText('Fecha de nacimiento'), '2015')

    expect(screen.getByRole('checkbox', { name: 'Crear cuenta de acceso' })).toBeDisabled()
    expect(screen.getByText(/Menor de 14 años/)).toBeInTheDocument()
  })

  it('da de alta sin cuenta, con solo el año', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true }) } as Response)
    render(<FormularioDeportista />)

    await usuario.type(screen.getByPlaceholderText('Ana Ruiz'), 'Ana Ruiz')
    await usuario.type(screen.getByLabelText('Fecha de nacimiento'), '2015')
    await usuario.click(screen.getByRole('button', { name: 'Dar de alta' }))

    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/deportistas', expect.objectContaining({ method: 'POST' })))
    expect(cuerpoEnviado()).toMatchObject({ nombre: 'Ana Ruiz', fechaNacimiento: '2015', crearCuenta: false })
    expect(await screen.findByText('Deportista dado de alta sin cuenta.')).toBeInTheDocument()
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('con 14 años cumplidos puede crear cuenta e invitar por email', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true }) } as Response)
    render(<FormularioDeportista />)

    await usuario.type(screen.getByPlaceholderText('Ana Ruiz'), 'Ana Ruiz')
    await usuario.type(screen.getByLabelText('Fecha de nacimiento'), '01/07/2010')
    await usuario.click(screen.getByRole('checkbox', { name: 'Crear cuenta de acceso' }))
    await usuario.type(screen.getByPlaceholderText('ana.ruiz@email.com'), 'ana.ruiz@email.com')
    await usuario.click(screen.getByRole('button', { name: 'Invitar deportista' }))

    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(cuerpoEnviado()).toMatchObject({
      fechaNacimiento: '01/07/2010',
      crearCuenta: true,
      metodo: 'email',
      email: 'ana.ruiz@email.com',
    })
    expect(await screen.findByText(/Invitación enviada/)).toBeInTheDocument()
    expect(screen.queryByTestId('contrasena-temporal')).not.toBeInTheDocument()
  })

  // Feature #647: ya no se crea con la contraseña fija "PASSWORD".
  it('con cuenta solo de usuario, muestra una vez la contraseña temporal generada', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, contrasenaTemporal: 'abcDEF234xyz' }),
    } as Response)
    render(<FormularioDeportista />)

    await usuario.type(screen.getByPlaceholderText('Ana Ruiz'), 'Ana Ruiz')
    await usuario.type(screen.getByLabelText('Fecha de nacimiento'), '2000')
    await usuario.click(screen.getByRole('checkbox', { name: 'Crear cuenta de acceso' }))
    await usuario.click(screen.getByRole('button', { name: 'Usuario' }))
    await usuario.type(screen.getByPlaceholderText('ana.ruiz'), 'ana.ruiz')
    await usuario.click(screen.getByRole('button', { name: 'Invitar deportista' }))

    expect(await screen.findByTestId('contrasena-temporal')).toHaveTextContent('abcDEF234xyz')
    expect(screen.getByText(/Cuenta creada\. Hazle llegar esta contraseña temporal/)).toBeInTheDocument()
    expect(cuerpoEnviado()).toMatchObject({ crearCuenta: true, metodo: 'usuario', username: 'ana.ruiz' })
  })
})
