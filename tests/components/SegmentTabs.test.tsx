import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SegmentTabs from '@/components/ui/SegmentTabs'

const OPCIONES = [
  { id: 'a', etiqueta: 'Entrenadores', icono: <span>icono-a</span> },
  { id: 'b', etiqueta: 'Deportistas', icono: <span>icono-b</span> },
]

describe('SegmentTabs', () => {
  it('marca la pestaña activa con aria-pressed', () => {
    render(<SegmentTabs opciones={OPCIONES} activa="a" onCambiar={() => {}} />)
    expect(screen.getByRole('button', { name: /Entrenadores/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /Deportistas/ })).toHaveAttribute('aria-pressed', 'false')
  })

  it('llama a onCambiar con el id de la pestaña pulsada', async () => {
    const usuario = userEvent.setup()
    const onCambiar = vi.fn()
    render(<SegmentTabs opciones={OPCIONES} activa="a" onCambiar={onCambiar} />)

    await usuario.click(screen.getByRole('button', { name: /Deportistas/ }))
    expect(onCambiar).toHaveBeenCalledWith('b')
  })

  // Issue #441 (MiEquipoCard/DetalleMiEquipoModal): variante de subrayado,
  // sin icono, para pestañas en estado local que no navegan por href.
  it('variante subrayado: sin icono, marca la activa igual que la píldora', async () => {
    const usuario = userEvent.setup()
    const onCambiar = vi.fn()
    const opcionesSinIcono = [
      { id: 'jugadores', etiqueta: 'Jugadores' },
      { id: 'tecnico', etiqueta: 'Cuerpo técnico' },
    ]
    render(<SegmentTabs variante="subrayado" opciones={opcionesSinIcono} activa="jugadores" onCambiar={onCambiar} />)

    expect(screen.getByRole('button', { name: 'Jugadores' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Cuerpo técnico' })).toHaveAttribute('aria-pressed', 'false')

    await usuario.click(screen.getByRole('button', { name: 'Cuerpo técnico' }))
    expect(onCambiar).toHaveBeenCalledWith('tecnico')
  })
})
