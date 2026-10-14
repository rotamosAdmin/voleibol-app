import { describe, it, expect, afterEach, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import TextoRecortado from '@/components/ui/TextoRecortado'

afterEach(() => {
  vi.restoreAllMocks()
})

// jsdom no calcula layout: scrollWidth y clientWidth son 0, así que nunca
// habría recorte. Se simula un texto que ocupa más que su caja.
function simularRecorte() {
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(300)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(120)
}

const NOMBRE = 'Club Voleibol Collado Villalba Cadete Negro'

describe('TextoRecortado', () => {
  it('si cabe entero, no es pulsable ni muestra popover', async () => {
    const usuario = userEvent.setup()
    render(<TextoRecortado texto={NOMBRE} />)

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    await usuario.hover(screen.getByText(NOMBRE))
    await usuario.click(screen.getByText(NOMBRE))
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('recortado: al pasar el ratón muestra el nombre completo y al salir lo oculta', async () => {
    simularRecorte()
    const usuario = userEvent.setup()
    render(<TextoRecortado texto={NOMBRE} />)

    const nombre = screen.getByRole('button', { name: NOMBRE })
    await usuario.hover(nombre)
    expect(screen.getByRole('tooltip')).toHaveTextContent(NOMBRE)
    expect(nombre).toHaveAttribute('aria-describedby', screen.getByRole('tooltip').id)

    await usuario.unhover(nombre)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('recortado: al tocarlo (sin hover) se abre, al volver a tocarlo se cierra', () => {
    simularRecorte()
    render(<TextoRecortado texto={NOMBRE} />)

    const nombre = screen.getByRole('button', { name: NOMBRE })
    // Un toque emula el hover con pointerType "touch": no debe abrir ni cerrar por sí solo.
    fireEvent.pointerEnter(nombre, { pointerType: 'touch' })
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()

    fireEvent.click(nombre)
    expect(screen.getByRole('tooltip')).toHaveTextContent(NOMBRE)

    fireEvent.click(nombre)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('recortado: se cierra al tocar fuera o al hacer scroll', () => {
    simularRecorte()
    render(
      <div>
        <TextoRecortado texto={NOMBRE} />
        <p>Fuera</p>
      </div>,
    )

    const nombre = screen.getByRole('button', { name: NOMBRE })
    fireEvent.click(nombre)
    fireEvent.pointerDown(screen.getByText('Fuera'))
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()

    fireEvent.click(nombre)
    fireEvent.scroll(window)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('recortado: con teclado, Enter lo abre y al perder el foco se cierra', async () => {
    simularRecorte()
    const usuario = userEvent.setup()
    render(<TextoRecortado texto={NOMBRE} />)

    await usuario.tab()
    expect(screen.getByRole('button', { name: NOMBRE })).toHaveFocus()
    await usuario.keyboard('{Enter}')
    expect(screen.getByRole('tooltip')).toHaveTextContent(NOMBRE)

    await usuario.tab()
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })
})
