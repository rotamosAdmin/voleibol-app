import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ModalAltaCompletada from '@/app/admin/personas/ModalAltaCompletada'

// Fin de un alta: confirma, y con cuenta dice usuario y/o email y, sin email,
// la contraseña temporal. Sin cuenta (menor de 14) solo confirma el alta.

const BASE = { nombre: 'Ana Ruiz', username: null, email: null, contrasenaTemporal: null }

describe('ModalAltaCompletada', () => {
  it('sin cuenta solo anuncia el alta', () => {
    render(<ModalAltaCompletada alta={BASE} onCerrar={vi.fn()} />)

    expect(screen.getByRole('dialog', { name: 'Alta completada' })).toBeInTheDocument()
    expect(screen.getByText(/se ha dado de alta correctamente, sin cuenta de acceso/)).toBeInTheDocument()
    expect(screen.queryByText('Usuario:')).not.toBeInTheDocument()
    expect(screen.queryByTestId('contrasena-temporal')).not.toBeInTheDocument()
  })

  it('con email muestra usuario y email, e indica que se ha enviado la invitación', () => {
    render(<ModalAltaCompletada alta={{ ...BASE, username: 'ana.ruiz', email: 'ana@email.com' }} onCerrar={vi.fn()} />)

    expect(screen.getByText('ana.ruiz')).toBeInTheDocument()
    expect(screen.getByText('ana@email.com')).toBeInTheDocument()
    expect(screen.getByText(/Se le ha enviado una invitación/)).toBeInTheDocument()
    expect(screen.queryByTestId('contrasena-temporal')).not.toBeInTheDocument()
  })

  it('sin email muestra el usuario y la contraseña temporal', () => {
    render(<ModalAltaCompletada alta={{ ...BASE, username: 'ana.ruiz', contrasenaTemporal: 'abcDEF234xyz' }} onCerrar={vi.fn()} />)

    expect(screen.getByText('ana.ruiz')).toBeInTheDocument()
    expect(screen.queryByText('Email:')).not.toBeInTheDocument()
    expect(screen.getByTestId('contrasena-temporal')).toHaveTextContent('abcDEF234xyz')
  })

  it('un mensaje propio sustituye al texto de alta nueva', () => {
    render(<ModalAltaCompletada alta={{ ...BASE, mensaje: 'Paula ya es también deportista.' }} onCerrar={vi.fn()} />)

    expect(screen.getByText('Paula ya es también deportista.')).toBeInTheDocument()
  })

  it('«Cerrar» lo cierra', async () => {
    const onCerrar = vi.fn()
    render(<ModalAltaCompletada alta={BASE} onCerrar={onCerrar} />)

    await userEvent.setup().click(screen.getAllByRole('button', { name: 'Cerrar' }).at(-1)!)

    expect(onCerrar).toHaveBeenCalled()
  })
})
