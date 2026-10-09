import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import SelectorMetodoAutenticacion from '@/app/admin/personas/SelectorMetodoAutenticacion'

function renderizar(metodo: 'email' | 'usuario' | 'ambos') {
  render(
    <SelectorMetodoAutenticacion
      idPrefix="prueba"
      metodo={metodo}
      onCambiarMetodo={vi.fn()}
      email=""
      onCambiarEmail={vi.fn()}
      username=""
      onCambiarUsername={vi.fn()}
    />
  )
}

describe('SelectorMetodoAutenticacion', () => {
  // Feature #647: ya no se crea con la contraseña fija "PASSWORD".
  it('solo con usuario, explica que se generará una contraseña temporal (sin mencionar "PASSWORD")', () => {
    renderizar('usuario')

    expect(screen.getByText(/contraseña temporal que verás una sola vez/)).toBeInTheDocument()
    expect(screen.queryByText(/PASSWORD/)).not.toBeInTheDocument()
  })

  it('con email, no muestra la ayuda de la contraseña temporal', () => {
    renderizar('email')

    expect(screen.queryByText(/contraseña temporal/)).not.toBeInTheDocument()
  })
})
