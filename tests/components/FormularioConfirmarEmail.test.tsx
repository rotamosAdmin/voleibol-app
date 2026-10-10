import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import FormularioConfirmarEmail from '@/app/confirmar-email/FormularioConfirmarEmail'

// Feature #675: el cambio de email se confirma con un botón, no al abrir el
// enlace (los escáneres de enlaces del correo no deben gastar el token).

const confirmarEmailDesdeEnlace = vi.fn()
vi.mock('@/lib/actions/auth', () => ({
  confirmarEmailDesdeEnlace: (token: string) => confirmarEmailDesdeEnlace(token),
}))

beforeEach(() => confirmarEmailDesdeEnlace.mockReset())

describe('FormularioConfirmarEmail', () => {
  it('no confirma nada hasta pulsar el botón; después lo indica', async () => {
    confirmarEmailDesdeEnlace.mockResolvedValue({ ok: true })
    render(<FormularioConfirmarEmail token="abc" />)

    expect(confirmarEmailDesdeEnlace).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar correo' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Correo confirmado.')
    expect(confirmarEmailDesdeEnlace).toHaveBeenCalledWith('abc')
    expect(screen.getByRole('link', { name: 'Ir a la aplicación' })).toHaveAttribute('href', '/')
  })

  it('muestra el error de un enlace no válido y deja reintentar', async () => {
    confirmarEmailDesdeEnlace.mockResolvedValue({ ok: false, error: 'Enlace caducado' })
    render(<FormularioConfirmarEmail token="abc" />)

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar correo' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Enlace caducado')
    expect(screen.getByRole('button', { name: 'Confirmar correo' })).toBeEnabled()
  })
})
