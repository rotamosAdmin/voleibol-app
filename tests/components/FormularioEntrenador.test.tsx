import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioEntrenador from '@/app/admin/personas/FormularioEntrenador'

// Movido de app/admin/entrenadores a app/admin/personas en la issue #276 —
// misma lógica (fetch a /api/entrenadores, sin tocar esa ruta), solo cambia
// de carpeta y se migra a tokens del Design System V2.

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

async function rellenarNombre(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.type(screen.getByLabelText('Nombre'), 'Ana')
  await usuario.type(screen.getByLabelText('Primer apellido'), 'Ruiz')
  await usuario.type(screen.getByLabelText('Segundo apellido'), 'López')
}

describe('FormularioEntrenador', () => {
  it('con nombre vacío, no envía nada y muestra el error', async () => {
    const usuario = userEvent.setup()
    render(<FormularioEntrenador />)

    await usuario.click(screen.getByRole('button', { name: /Invitar entrenador/ }))

    expect(await screen.findByText('Completa el nombre.')).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })

  // Feature #144: el primer apellido es obligatorio.
  it('sin primer apellido, no envía nada y muestra el error', async () => {
    const usuario = userEvent.setup()
    render(<FormularioEntrenador />)

    await usuario.type(screen.getByLabelText('Nombre'), 'Ana')
    await usuario.click(screen.getByRole('button', { name: /Invitar entrenador/ }))

    expect(await screen.findByText('Completa el primer apellido.')).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })

  // Feature #144: ya no hay selector de método ni campo de usuario.
  it('no pide el nombre de usuario: lo genera la app', () => {
    render(<FormularioEntrenador />)

    expect(screen.queryByText('Método de acceso')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Nombre de usuario')).not.toBeInTheDocument()
    expect(screen.getByText(/Opcional\. Sin email/)).toBeInTheDocument()
  })

  it('invita con rol "entrenador" por defecto y muestra el usuario asignado', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, username: 'ana.ruilop' }) } as Response)
    render(<FormularioEntrenador />)

    await rellenarNombre(usuario)
    await usuario.type(screen.getByLabelText('Email'), 'ana.ruiz@email.com')
    await usuario.click(screen.getByRole('button', { name: /Invitar entrenador/ }))

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        '/api/entrenadores',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            nombre: 'Ana',
            primerApellido: 'Ruiz',
            segundoApellido: 'López',
            email: 'ana.ruiz@email.com',
            rol: 'entrenador',
          }),
        })
      )
    )
    expect(await screen.findByText(/Invitación enviada\..*Su usuario es ana\.ruilop\./)).toBeInTheDocument()
    expect(screen.queryByTestId('contrasena-temporal')).not.toBeInTheDocument()
    expect(routerRefresh).toHaveBeenCalled()
  })

  // Bugfix #645 (mensaje) y feature #647 (contraseña temporal, ya no "PASSWORD").
  it('sin email, muestra el usuario y la contraseña temporal generada, no el mensaje de email', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, username: 'ana.ruilop', contrasenaTemporal: 'abcDEF234xyz' }),
    } as Response)
    render(<FormularioEntrenador />)

    await rellenarNombre(usuario)
    await usuario.click(screen.getByRole('button', { name: /Invitar entrenador/ }))

    expect(await screen.findByText(/Cuenta creada con el usuario ana\.ruilop\. Hazle llegar esta contraseña temporal/)).toBeInTheDocument()
    expect(screen.getByTestId('contrasena-temporal')).toHaveTextContent('abcDEF234xyz')
    expect(screen.getByRole('button', { name: /Copiar/ })).toBeInTheDocument()
    expect(screen.queryByText(/Recibirá un email/)).not.toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(
      '/api/entrenadores',
      expect.objectContaining({
        body: JSON.stringify({ nombre: 'Ana', primerApellido: 'Ruiz', segundoApellido: 'López', email: '', rol: 'entrenador' }),
      })
    )
  })

  it.each([
    ['Administrador', 'admin', /Invitar administrador/],
    ['Secretaría', 'secretaria', /Invitar secretario\/a/],
    ['Director técnico', 'director_tecnico', /Invitar director\/a técnico\/a/],
    ['Material', 'responsable_material', /Invitar responsable de material/],
    ['Árbitro', 'arbitro', /Invitar árbitro\/a/],
  ])('con permiso, al elegir el rol "%s" invita con rol "%s"', async (etiqueta, rol, boton) => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, username: 'ana.ruilop' }) } as Response)
    render(<FormularioEntrenador puedeAltaAdministracion />)

    await rellenarNombre(usuario)
    await usuario.type(screen.getByLabelText('Email'), 'ana.ruiz@email.com')
    await usuario.click(screen.getByRole('button', { name: etiqueta }))
    await usuario.click(screen.getByRole('button', { name: boton }))

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        '/api/entrenadores',
        expect.objectContaining({
          body: JSON.stringify({
            nombre: 'Ana',
            primerApellido: 'Ruiz',
            segundoApellido: 'López',
            email: 'ana.ruiz@email.com',
            rol,
          }),
        })
      )
    )
  })

  it('sin permiso para dar de alta administración (secretaria), solo ofrece entrenador y árbitro (feature #831)', () => {
    render(<FormularioEntrenador />)

    expect(screen.getByRole('button', { name: 'Entrenador' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Árbitro' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Administrador' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Secretaría' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Director técnico' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Material' })).not.toBeInTheDocument()
  })

  // Feature #875: «Nuevo árbitro» de la pestaña Árbitros no elige el rol.
  it('con rolFijo "arbitro" no ofrece el selector de rol e invita siempre como árbitro', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, username: 'ana.ruilop' }) } as Response)
    render(<FormularioEntrenador rolFijo="arbitro" />)

    expect(screen.queryByText('Rol')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Entrenador' })).not.toBeInTheDocument()

    await rellenarNombre(usuario)
    await usuario.type(screen.getByLabelText('Email'), 'ana.ruiz@email.com')
    await usuario.click(screen.getByRole('button', { name: /Invitar árbitro\/a/ }))

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        '/api/entrenadores',
        expect.objectContaining({ body: expect.stringContaining('"rol":"arbitro"') })
      )
    )
  })

  it('si la API devuelve error, lo muestra y no refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      json: async () => ({ error: 'Ya existe una cuenta con ese email. Usa otro distinto.' }),
    } as Response)
    render(<FormularioEntrenador />)

    await rellenarNombre(usuario)
    await usuario.type(screen.getByLabelText('Email'), 'ana.ruiz@email.com')
    await usuario.click(screen.getByRole('button', { name: /Invitar entrenador/ }))

    expect(await screen.findByText('Ya existe una cuenta con ese email. Usa otro distinto.')).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })
})
