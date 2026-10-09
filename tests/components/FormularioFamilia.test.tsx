import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioFamilia from '@/app/admin/personas/FormularioFamilia'

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

const DEPORTISTAS = [{ id: 'dep-1', nombre: 'Lucía García' }]

async function rellenarNuevaPersona(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.type(screen.getByLabelText('Nombre'), 'Marta')
  await usuario.type(screen.getByLabelText('Primer apellido'), 'García')
  await usuario.click(screen.getByRole('button', { name: 'Seleccionar hijos' }))
  await usuario.click(screen.getByRole('checkbox', { name: 'Lucía García' }))
  await usuario.click(screen.getByRole('button', { name: 'Aceptar' }))
}

describe('FormularioFamilia', () => {
  it('alta con email: muestra el mensaje de invitación', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, username: 'marta.gar' }) } as Response)
    render(<FormularioFamilia deportistasDisponibles={DEPORTISTAS} personasVinculables={[]} />)

    await rellenarNuevaPersona(usuario)
    await usuario.type(screen.getByLabelText('Email'), 'marta@email.com')
    await usuario.click(screen.getByRole('button', { name: 'Invitar familia' }))

    expect(await screen.findByText(/Invitación enviada\. Recibirá un email.*Su usuario es marta\.gar\./)).toBeInTheDocument()
    expect(routerRefresh).toHaveBeenCalled()
  })

  // Bugfix #645 (mensaje) y feature #647 (contraseña temporal, ya no "PASSWORD").
  // Feature #144: sin email, la cuenta solo lleva el usuario que genera la app.
  it('alta sin email: muestra el usuario y la contraseña temporal generados, no el mensaje de email', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, username: 'marta.gar', contrasenaTemporal: 'abcDEF234xyz' }),
    } as Response)
    render(<FormularioFamilia deportistasDisponibles={DEPORTISTAS} personasVinculables={[]} />)

    await rellenarNuevaPersona(usuario)
    await usuario.click(screen.getByRole('button', { name: 'Invitar familia' }))

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        '/api/familias',
        expect.objectContaining({
          body: JSON.stringify({
            nombre: 'Marta',
            primerApellido: 'García',
            segundoApellido: '',
            email: '',
            deportistaIds: ['dep-1'],
          }),
        })
      )
    )
    expect(await screen.findByText(/Cuenta creada con el usuario marta\.gar\. Hazle llegar esta contraseña temporal/)).toBeInTheDocument()
    expect(screen.getByTestId('contrasena-temporal')).toHaveTextContent('abcDEF234xyz')
    expect(screen.queryByText(/Recibirá un email/)).not.toBeInTheDocument()
  })
})
