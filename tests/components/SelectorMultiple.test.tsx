import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import SelectorMultiple from '@/components/ui/SelectorMultiple'

const OPCIONES = [
  { value: 'federado', label: 'Federado' },
  { value: 'ads', label: 'ADS' },
  { value: 'nacional', label: 'Nacional' },
]

function renderizar(props: Partial<Parameters<typeof SelectorMultiple>[0]> = {}) {
  const onCambiar = vi.fn()
  render(<SelectorMultiple etiqueta="Tipo de liga" opciones={OPCIONES} valor={['federado', 'nacional']} onCambiar={onCambiar} {...props} />)
  return onCambiar
}

describe('SelectorMultiple', () => {
  it('el campo resume lo marcado y las casillas solo se ven al abrirlo', () => {
    renderizar()

    const campo = screen.getByRole('button', { name: 'Tipo de liga: Federado, Nacional' })
    expect(campo).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()

    fireEvent.click(campo)
    expect(campo).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('checkbox', { name: 'Federado' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'ADS' })).not.toBeChecked()
  })

  it('con todo marcado dice «Todos»', () => {
    renderizar({ valor: ['federado', 'ads', 'nacional'] })
    expect(screen.getByRole('button', { name: 'Tipo de liga: Todos' })).toBeInTheDocument()
  })

  it('al marcar o desmarcar devuelve los valores en el orden de las opciones', () => {
    const onCambiar = renderizar()
    fireEvent.click(screen.getByRole('button'))

    fireEvent.click(screen.getByRole('checkbox', { name: 'ADS' }))
    expect(onCambiar).toHaveBeenLastCalledWith(['federado', 'ads', 'nacional'])

    fireEvent.click(screen.getByRole('checkbox', { name: 'Federado' }))
    expect(onCambiar).toHaveBeenLastCalledWith(['nacional'])
  })

  it('la última opción marcada no se puede desmarcar (salvo con alMenosUna={false})', () => {
    renderizar({ valor: ['ads'] })
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByRole('checkbox', { name: 'ADS' })).toBeDisabled()
  })

  it('sin alMenosUna deja desmarcarlo todo', () => {
    const onCambiar = renderizar({ valor: ['ads'], alMenosUna: false })
    fireEvent.click(screen.getByRole('button'))
    fireEvent.click(screen.getByRole('checkbox', { name: 'ADS' }))
    expect(onCambiar).toHaveBeenCalledWith([])
  })

  it('Escape cierra el desplegable y devuelve el foco al campo', () => {
    renderizar()
    const campo = screen.getByRole('button')
    fireEvent.click(campo)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(campo).toHaveFocus()
  })

  it('pulsar fuera lo cierra', () => {
    renderizar()
    fireEvent.click(screen.getByRole('button'))

    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('dentro de un modal, Escape cierra solo el desplegable y no llega al modal', () => {
    const alTeclear = vi.fn()
    document.addEventListener('keydown', alTeclear)
    renderizar()
    fireEvent.click(screen.getByRole('button'))

    fireEvent.keyDown(screen.getByRole('checkbox', { name: 'ADS' }), { key: 'Escape' })
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(alTeclear).not.toHaveBeenCalled()
    document.removeEventListener('keydown', alTeclear)
  })
})
