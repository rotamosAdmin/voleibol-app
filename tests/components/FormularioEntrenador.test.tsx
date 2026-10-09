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

describe('FormularioEntrenador', () => {
  it('con nombre vacío, no envía nada y muestra el error', async () => {
    const usuario = userEvent.setup()
    render(<FormularioEntrenador />)

    await usuario.click(screen.getByRole('button', { name: /Invitar entrenador/ }))

    expect(await screen.findByText('Completa el nombre.')).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('invita con rol "entrenador" por defecto', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({}) } as Response)
    render(<FormularioEntrenador />)

    await usuario.type(screen.getByPlaceholderText('Ana Ruiz'), 'Ana Ruiz')
    await usuario.type(screen.getByPlaceholderText('ana.ruiz@email.com'), 'ana.ruiz@email.com')
    await usuario.click(screen.getByRole('button', { name: /Invitar entrenador/ }))

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        '/api/entrenadores',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            nombre: 'Ana Ruiz',
            metodo: 'email',
            email: 'ana.ruiz@email.com',
            username: '',
            rol: 'entrenador',
          }),
        })
      )
    )
    expect(await screen.findByText(/Invitación enviada/)).toBeInTheDocument()
    expect(screen.queryByTestId('contrasena-temporal')).not.toBeInTheDocument()
    expect(routerRefresh).toHaveBeenCalled()
  })

  // Bugfix #645 (mensaje) y feature #647 (contraseña temporal, ya no "PASSWORD").
  it('con método "Usuario", muestra la contraseña temporal generada, no el mensaje de email', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, contrasenaTemporal: 'abcDEF234xyz' }) } as Response)
    render(<FormularioEntrenador />)

    await usuario.type(screen.getByPlaceholderText('Ana Ruiz'), 'Ana Ruiz')
    await usuario.click(screen.getByRole('button', { name: 'Usuario' }))
    await usuario.type(screen.getByPlaceholderText('ana.ruiz'), 'ana.ruiz')
    await usuario.click(screen.getByRole('button', { name: /Invitar entrenador/ }))

    expect(await screen.findByText(/Cuenta creada\. Hazle llegar esta contraseña temporal/)).toBeInTheDocument()
    expect(screen.getByTestId('contrasena-temporal')).toHaveTextContent('abcDEF234xyz')
    expect(screen.getByRole('button', { name: /Copiar/ })).toBeInTheDocument()
    expect(screen.queryByText(/Recibirá un email/)).not.toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith(
      '/api/entrenadores',
      expect.objectContaining({
        body: JSON.stringify({ nombre: 'Ana Ruiz', metodo: 'usuario', email: '', username: 'ana.ruiz', rol: 'entrenador' }),
      })
    )
  })

  it.each([
    ['Administrador', 'admin', /Invitar administrador/],
    ['Secretaría', 'secretaria', /Invitar secretario\/a/],
    ['Director técnico', 'director_tecnico', /Invitar director\/a técnico\/a/],
    ['Material', 'responsable_material', /Invitar responsable de material/],
  ])('con permiso, al elegir el rol "%s" invita con rol "%s"', async (etiqueta, rol, boton) => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({}) } as Response)
    render(<FormularioEntrenador puedeAltaAdministracion />)

    await usuario.type(screen.getByPlaceholderText('Ana Ruiz'), 'Ana Ruiz')
    await usuario.type(screen.getByPlaceholderText('ana.ruiz@email.com'), 'ana.ruiz@email.com')
    await usuario.click(screen.getByRole('button', { name: etiqueta }))
    await usuario.click(screen.getByRole('button', { name: boton }))

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        '/api/entrenadores',
        expect.objectContaining({
          body: JSON.stringify({
            nombre: 'Ana Ruiz',
            metodo: 'email',
            email: 'ana.ruiz@email.com',
            username: '',
            rol,
          }),
        })
      )
    )
  })

  it('sin permiso para dar de alta administración (secretaria), no muestra el selector de rol', () => {
    render(<FormularioEntrenador />)

    expect(screen.queryByText('Rol')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Administrador' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Secretaría' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Director técnico' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Material' })).not.toBeInTheDocument()
  })

  it('si la API devuelve error, lo muestra y no refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      json: async () => ({ error: 'Ya existe una persona con ese nombre.' }),
    } as Response)
    render(<FormularioEntrenador />)

    await usuario.type(screen.getByPlaceholderText('Ana Ruiz'), 'Ana Ruiz')
    await usuario.type(screen.getByPlaceholderText('ana.ruiz@email.com'), 'ana.ruiz@email.com')
    await usuario.click(screen.getByRole('button', { name: /Invitar entrenador/ }))

    expect(await screen.findByText('Ya existe una persona con ese nombre.')).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })
})
