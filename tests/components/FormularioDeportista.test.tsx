import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioDeportista from '@/app/admin/personas/FormularioDeportista'

// Feature #579: fecha de nacimiento obligatoria (año o fecha completa) y
// cuenta opcional, imposible para un menor de 14.

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

function cuerpoEnviado() {
  return JSON.parse((vi.mocked(fetch).mock.calls[0][1] as RequestInit).body as string)
}

describe('FormularioDeportista', () => {
  it('sin fecha de nacimiento, no envía nada y muestra el error', async () => {
    const usuario = userEvent.setup()
    render(<FormularioDeportista />)

    await usuario.type(screen.getByPlaceholderText('Ana Ruiz'), 'Ana Ruiz')
    await usuario.click(screen.getByRole('button', { name: 'Dar de alta' }))

    expect(await screen.findByText('La fecha de nacimiento es obligatoria.')).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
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
  })
})
