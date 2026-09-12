import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioEntrenador from '@/app/admin/entrenadores/FormularioEntrenador'

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

async function rellenarFormulario(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.type(screen.getByPlaceholderText('Ana Ruiz'), 'Ana Ruiz')
  await usuario.type(screen.getByPlaceholderText('ana.ruiz@email.com'), 'ana.ruiz@email.com')
}

describe('FormularioEntrenador', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
  })

  it('con campos incompletos, no llama a fetch y muestra el error', async () => {
    const usuario = userEvent.setup()
    render(<FormularioEntrenador />)

    await usuario.click(screen.getByRole('button', { name: 'Invitar entrenador' }))

    expect(await screen.findByText('Completa nombre y email.')).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('respuesta no ok: muestra el error de la API', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      json: async () => ({ error: 'Ya existe un entrenador con ese email.' }),
    } as Response)
    render(<FormularioEntrenador />)

    await rellenarFormulario(usuario)
    await usuario.click(screen.getByRole('button', { name: 'Invitar entrenador' }))

    expect(await screen.findByText('Ya existe un entrenador con ese email.')).toBeInTheDocument()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('respuesta no ok sin mensaje: muestra el error genérico', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({ ok: false, json: async () => ({}) } as Response)
    render(<FormularioEntrenador />)

    await rellenarFormulario(usuario)
    await usuario.click(screen.getByRole('button', { name: 'Invitar entrenador' }))

    expect(await screen.findByText('No se ha podido invitar al entrenador.')).toBeInTheDocument()
  })

  it('camino feliz: envía la petición, limpia el formulario y refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({}) } as Response)
    render(<FormularioEntrenador />)

    await rellenarFormulario(usuario)
    await usuario.click(screen.getByRole('button', { name: 'Invitar entrenador' }))

    expect(
      await screen.findByText('Invitación enviada. Recibirá un email para crear su contraseña.')
    ).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith('/api/entrenadores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre: 'Ana Ruiz', email: 'ana.ruiz@email.com', rol: 'entrenador' }),
    })
    expect(screen.getByPlaceholderText('Ana Ruiz')).toHaveValue('')
    expect(screen.getByPlaceholderText('ana.ruiz@email.com')).toHaveValue('')
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('marcando "Dar de alta como administrador": envía rol admin y cambia el botón', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({}) } as Response)
    render(<FormularioEntrenador />)

    await rellenarFormulario(usuario)
    await usuario.click(screen.getByRole('checkbox', { name: /dar de alta como administrador/i }))
    await usuario.click(screen.getByRole('button', { name: 'Invitar administrador' }))

    expect(
      await screen.findByText('Invitación enviada. Recibirá un email para crear su contraseña.')
    ).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledWith('/api/entrenadores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre: 'Ana Ruiz', email: 'ana.ruiz@email.com', rol: 'admin' }),
    })
  })
})
