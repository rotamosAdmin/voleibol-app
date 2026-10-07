import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FilterBar from '@/components/ui/FilterBar'

const FILTROS = [
  {
    id: 'equipo',
    etiqueta: 'Equipo',
    opciones: [
      { value: 'todos', label: 'Todos' },
      { value: 'Infantil A', label: 'Infantil A' },
    ],
  },
]

describe('FilterBar', () => {
  it('muestra un select por filtro con su valor actual', () => {
    render(<FilterBar filtros={FILTROS} valores={{ equipo: 'Infantil A' }} onCambiar={() => {}} />)
    expect(screen.getByRole('combobox')).toHaveValue('Infantil A')
  })

  it('llama a onCambiar con el id del filtro y el nuevo valor', async () => {
    const usuario = userEvent.setup()
    const onCambiar = vi.fn()
    render(<FilterBar filtros={FILTROS} valores={{ equipo: 'todos' }} onCambiar={onCambiar} />)

    await usuario.selectOptions(screen.getByRole('combobox'), 'Infantil A')
    expect(onCambiar).toHaveBeenCalledWith('equipo', 'Infantil A')
  })

  it('muestra el contador de resultados cuando se pasa', () => {
    render(<FilterBar filtros={FILTROS} valores={{}} onCambiar={() => {}} resultados={7} />)
    expect(screen.getByText('7 resultados')).toBeInTheDocument()
  })

  it('con `inicio` (feature #636), pinta esos controles en la misma barra, antes de los filtros', () => {
    render(<FilterBar inicio={<button type="button">Semana</button>} filtros={FILTROS} valores={{}} onCambiar={() => {}} resultados={2} />)
    const boton = screen.getByRole('button', { name: 'Semana' })
    const select = screen.getByRole('combobox')
    expect(boton.compareDocumentPosition(select) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByText('2 resultados')).toBeInTheDocument()
  })
})
