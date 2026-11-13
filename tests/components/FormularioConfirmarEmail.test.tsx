import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import FormularioConfirmarEmail from '@/app/confirmar-email/FormularioConfirmarEmail'

// Features #675 y #1084: el cambio de email se aprueba y se confirma con un
// botón, no al abrir el enlace (los escáneres de enlaces del correo no deben
// gastar el token).

const confirmarEmailDesdeEnlace = vi.fn()
const aprobarCambioEmailDesdeEnlace = vi.fn()
vi.mock('@/lib/actions/auth', () => ({
  confirmarEmailDesdeEnlace: (token: string) => confirmarEmailDesdeEnlace(token),
  aprobarCambioEmailDesdeEnlace: (token: string) => aprobarCambioEmailDesdeEnlace(token),
}))

beforeEach(() => {
  confirmarEmailDesdeEnlace.mockReset()
  aprobarCambioEmailDesdeEnlace.mockReset()
})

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

  it('en el paso de aprobar, aprueba con su acción y avisa de que falta confirmar la dirección nueva', async () => {
    aprobarCambioEmailDesdeEnlace.mockResolvedValue({ ok: true })
    render(<FormularioConfirmarEmail token="xyz" paso="aprobar" />)

    expect(aprobarCambioEmailDesdeEnlace).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Aprobar el cambio' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Cambio aprobado.')
    expect(screen.getByRole('status')).toHaveTextContent('el correo no cambiará hasta que se abra')
    expect(aprobarCambioEmailDesdeEnlace).toHaveBeenCalledWith('xyz')
    expect(confirmarEmailDesdeEnlace).not.toHaveBeenCalled()
  })
})
