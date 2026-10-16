import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioDeportista from '@/app/admin/personas/FormularioDeportista'

// Feature #579: fecha de nacimiento (año o fecha completa) y cuenta
// opcional, imposible para un menor de 14. Feature #622: la fecha es
// opcional; sin ella, "Ha cumplido 14 años" decide si admite cuenta.

const routerRefresh = vi.fn()
const altaCompletada = vi.fn()

beforeEach(() => {
  altaCompletada.mockReset()
})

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
    render(<FormularioDeportista onAltaCompletada={altaCompletada} />)

    await usuario.type(screen.getByLabelText('Nombre'), 'Ana')
    await usuario.type(screen.getByLabelText('Primer apellido'), 'Ruiz')
    expect(screen.getByRole('checkbox', { name: 'Crear cuenta de acceso' })).toBeDisabled()
    await usuario.click(screen.getByRole('button', { name: 'Dar de alta' }))

    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(cuerpoEnviado()).toMatchObject({ fechaNacimiento: '', mayorDe14SinFecha: false, crearCuenta: false })
  })

  it('sin fecha, "Ha cumplido 14 años" permite crear cuenta', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true }) } as Response)
    render(<FormularioDeportista onAltaCompletada={altaCompletada} />)

    await usuario.type(screen.getByLabelText('Nombre'), 'Ana')
    await usuario.type(screen.getByLabelText('Primer apellido'), 'Ruiz')
    await usuario.click(screen.getByRole('checkbox', { name: 'Ha cumplido 14 años' }))
    await usuario.click(screen.getByRole('checkbox', { name: 'Crear cuenta de acceso' }))
    await usuario.type(screen.getByLabelText('Email'), 'ana.ruiz@email.com')
    await usuario.click(screen.getByRole('button', { name: 'Invitar deportista' }))

    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(cuerpoEnviado()).toMatchObject({ fechaNacimiento: '', mayorDe14SinFecha: true, crearCuenta: true })
  })

  it('con fecha no aparece "Ha cumplido 14 años"', async () => {
    const usuario = userEvent.setup()
    render(<FormularioDeportista onAltaCompletada={altaCompletada} />)

    await usuario.type(screen.getByLabelText('Fecha de nacimiento'), '2015')

    expect(screen.queryByRole('checkbox', { name: 'Ha cumplido 14 años' })).not.toBeInTheDocument()
  })

  it('un menor de 14 no puede marcar "Crear cuenta de acceso"', async () => {
    const usuario = userEvent.setup()
    render(<FormularioDeportista onAltaCompletada={altaCompletada} />)

    await usuario.type(screen.getByLabelText('Fecha de nacimiento'), '2015')

    expect(screen.getByRole('checkbox', { name: 'Crear cuenta de acceso' })).toBeDisabled()
    expect(screen.getByText(/Menor de 14 años/)).toBeInTheDocument()
  })

  it('da de alta sin cuenta, con solo el año', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true }) } as Response)
    render(<FormularioDeportista onAltaCompletada={altaCompletada} />)

    await usuario.type(screen.getByLabelText('Nombre'), 'Ana')
    await usuario.type(screen.getByLabelText('Primer apellido'), 'Ruiz')
    await usuario.type(screen.getByLabelText('Fecha de nacimiento'), '2015')
    await usuario.click(screen.getByRole('button', { name: 'Dar de alta' }))

    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/deportistas', expect.objectContaining({ method: 'POST' })))
    expect(cuerpoEnviado()).toMatchObject({ nombre: 'Ana', primerApellido: 'Ruiz', segundoApellido: '', fechaNacimiento: '2015', crearCuenta: false })
    // Sin cuenta (menor de 14): se avisa del fin del alta sin usuario ni contraseña.
    await waitFor(() =>
      expect(altaCompletada).toHaveBeenCalledWith({ nombre: 'Ana Ruiz', username: null, email: null, contrasenaTemporal: null })
    )
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('con 14 años cumplidos puede crear cuenta e invitar por email', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, username: 'ana.rui' }) } as Response)
    render(<FormularioDeportista onAltaCompletada={altaCompletada} />)

    await usuario.type(screen.getByLabelText('Nombre'), 'Ana')
    await usuario.type(screen.getByLabelText('Primer apellido'), 'Ruiz')
    await usuario.type(screen.getByLabelText('Fecha de nacimiento'), '01/07/2010')
    await usuario.click(screen.getByRole('checkbox', { name: 'Crear cuenta de acceso' }))
    await usuario.type(screen.getByLabelText('Email'), 'ana.ruiz@email.com')
    await usuario.click(screen.getByRole('button', { name: 'Invitar deportista' }))

    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(cuerpoEnviado()).toMatchObject({
      fechaNacimiento: '01/07/2010',
      crearCuenta: true,
      email: 'ana.ruiz@email.com',
    })
    await waitFor(() =>
      expect(altaCompletada).toHaveBeenCalledWith({ nombre: 'Ana Ruiz', username: 'ana.rui', email: 'ana.ruiz@email.com', contrasenaTemporal: null })
    )
  })

  // Feature #647: ya no se crea con la contraseña fija "PASSWORD". Feature
  // #144: sin email, la cuenta solo lleva el usuario que genera la app.
  it('con cuenta sin email, muestra una vez el usuario y la contraseña temporal generados', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, username: 'ana.rui', contrasenaTemporal: 'abcDEF234xyz' }),
    } as Response)
    render(<FormularioDeportista onAltaCompletada={altaCompletada} />)

    await usuario.type(screen.getByLabelText('Nombre'), 'Ana')
    await usuario.type(screen.getByLabelText('Primer apellido'), 'Ruiz')
    await usuario.type(screen.getByLabelText('Fecha de nacimiento'), '2000')
    await usuario.click(screen.getByRole('checkbox', { name: 'Crear cuenta de acceso' }))
    expect(screen.queryByLabelText('Nombre de usuario')).not.toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: 'Invitar deportista' }))

    await waitFor(() =>
      expect(altaCompletada).toHaveBeenCalledWith({ nombre: 'Ana Ruiz', username: 'ana.rui', email: null, contrasenaTemporal: 'abcDEF234xyz' })
    )
    expect(cuerpoEnviado()).toMatchObject({ crearCuenta: true, email: '' })
    expect(cuerpoEnviado()).not.toHaveProperty('username')
  })

  // Bugfix #668: con el mismo nombre y apellidos que otra persona, el
  // servidor no crea nada y el formulario pregunta si es la misma.
  describe('persona con el mismo nombre y apellidos', () => {
    const ENTRENADORA = { id: 'persona-1', nombre: 'Paula Carrillo Bernal', roles: ['entrenador'] }

    async function altaConDuplicado() {
      const usuario = userEvent.setup()
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 409,
        json: async () => ({ error: 'Ya existe una persona con un nombre igual o muy parecido.', posiblesDuplicados: [ENTRENADORA] }),
      } as Response)
      render(<FormularioDeportista onAltaCompletada={altaCompletada} />)
      await usuario.type(screen.getByLabelText('Nombre'), 'Paula')
      await usuario.type(screen.getByLabelText('Primer apellido'), 'Carrillo')
      await usuario.click(screen.getByRole('button', { name: 'Dar de alta' }))
      await screen.findByText('Paula Carrillo Bernal (entrenador)')
      return usuario
    }

    it('muestra la persona existente con sus roles y las dos opciones', async () => {
      await altaConDuplicado()

      expect(screen.getByText('Ya existe una persona con un nombre igual o muy parecido. ¿Es la misma?')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Es la misma persona: añadir rol de deportista' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Es otra persona: crear igualmente' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Dar de alta' })).not.toBeInTheDocument()
    })

    it('"Es la misma persona" le añade el rol sin crear otra', async () => {
      const usuario = await altaConDuplicado()
      vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, rolAnadido: true }) } as Response)

      await usuario.click(screen.getByRole('button', { name: 'Es la misma persona: añadir rol de deportista' }))

      await waitFor(() =>
        expect(altaCompletada).toHaveBeenCalledWith(expect.objectContaining({ mensaje: 'Paula Carrillo Bernal ya es también deportista.', username: null }))
      )
      expect(JSON.parse((vi.mocked(fetch).mock.calls[1][1] as RequestInit).body as string)).toEqual({ personaExistenteId: 'persona-1' })
    })

    it('"Es otra persona" repite el alta confirmando el homónimo', async () => {
      const usuario = await altaConDuplicado()
      vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true }) } as Response)

      await usuario.click(screen.getByRole('button', { name: 'Es otra persona: crear igualmente' }))

      await waitFor(() => expect(altaCompletada).toHaveBeenCalled())
      expect(JSON.parse((vi.mocked(fetch).mock.calls[1][1] as RequestInit).body as string)).toMatchObject({
        nombre: 'Paula',
        primerApellido: 'Carrillo',
        confirmarHomonimo: true,
      })
    })

    it('cambiar el nombre retira el aviso', async () => {
      const usuario = await altaConDuplicado()

      await usuario.type(screen.getByLabelText('Segundo apellido'), 'X')

      expect(screen.queryByText('Paula Carrillo Bernal (entrenador)')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Dar de alta' })).toBeInTheDocument()
    })

    it('si ya es deportista no ofrece añadir el rol', async () => {
      const usuario = userEvent.setup()
      vi.mocked(fetch).mockResolvedValueOnce({
        ok: false,
        status: 409,
        json: async () => ({ posiblesDuplicados: [{ ...ENTRENADORA, roles: ['deportista', 'entrenador'] }] }),
      } as Response)
      render(<FormularioDeportista onAltaCompletada={altaCompletada} />)
      await usuario.type(screen.getByLabelText('Nombre'), 'Paula')
      await usuario.type(screen.getByLabelText('Primer apellido'), 'Carrillo')
      await usuario.click(screen.getByRole('button', { name: 'Dar de alta' }))

      expect(await screen.findByText('Ya es deportista.')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Es la misma persona: añadir rol de deportista' })).not.toBeInTheDocument()
    })
  })
})
