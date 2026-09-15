import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { UserSearch, Filter, Plus } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'

describe('EmptyState', () => {
  it('muestra icono, título y descripción', () => {
    render(<EmptyState icono={<UserSearch size={48} />} titulo="No se han encontrado personas" descripcion="Prueba a cambiar los filtros." />)

    expect(screen.getByText('No se han encontrado personas')).toBeInTheDocument()
    expect(screen.getByText('Prueba a cambiar los filtros.')).toBeInTheDocument()
  })

  it('sin descripción, no rompe', () => {
    render(<EmptyState icono={<UserSearch size={48} />} titulo="Sin datos" />)
    expect(screen.getByText('Sin datos')).toBeInTheDocument()
  })

  it('sin primario ni secundario, no muestra botones', () => {
    render(<EmptyState icono={<UserSearch size={48} />} titulo="Sin datos" />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('llama a los callbacks de primario y secundario al pulsarlos', async () => {
    const usuario = userEvent.setup()
    const onPrimario = vi.fn()
    const onSecundario = vi.fn()
    render(
      <EmptyState
        icono={<UserSearch size={48} />}
        titulo="No se han encontrado personas"
        secundario={{ label: 'Modificar filtros', icono: <Filter size={18} />, onClick: onSecundario }}
        primario={{ label: 'Añadir persona', icono: <Plus size={18} />, onClick: onPrimario }}
      />
    )

    await usuario.click(screen.getByRole('button', { name: /Modificar filtros/ }))
    expect(onSecundario).toHaveBeenCalledTimes(1)
    await usuario.click(screen.getByRole('button', { name: /Añadir persona/ }))
    expect(onPrimario).toHaveBeenCalledTimes(1)
  })

  it('variante compacta muestra el mismo contenido en una fila', () => {
    render(
      <EmptyState
        compacta
        icono={<UserSearch size={32} />}
        titulo="Sin datos disponibles"
        descripcion="No hay información para mostrar."
        secundario={{ label: 'Modificar filtros' }}
      />
    )

    expect(screen.getByText('Sin datos disponibles')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Modificar filtros' })).toBeInTheDocument()
  })
})
