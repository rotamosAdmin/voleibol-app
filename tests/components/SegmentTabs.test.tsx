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

  // Feature #670 (pestañas de Ajustes): con `href`, cada opción es un enlace
  // con la misma píldora, y la activa se anuncia con aria-current.
  it('opciones con href: enlaces, la activa con aria-current y fondo verde', () => {
    const opcionesEnlace = [
      { id: 'a', etiqueta: 'Identidad', href: '/x/identidad' },
      { id: 'b', etiqueta: 'General', href: '/x/general' },
    ]
    render(<SegmentTabs opciones={opcionesEnlace} activa="b" />)

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Identidad' })).toHaveAttribute('href', '/x/identidad')
    expect(screen.getByRole('link', { name: 'General' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'General' })).toHaveClass('bg-club', 'text-white')
    expect(screen.getByRole('link', { name: 'Identidad' })).not.toHaveAttribute('aria-current')
  })

  // Feature #672 (mockup docs/mockups/adjustments): pestañas seguidas sobre
  // un mismo fondo verde claro, sin borde; la activa, bloque verde (no píldora).
  it('variante bloque: fondo verde claro común, activa en bloque verde, sin bordes', () => {
    const opcionesEnlace = [
      { id: 'a', etiqueta: 'Identidad', href: '/x/identidad' },
      { id: 'b', etiqueta: 'General', href: '/x/general' },
    ]
    render(<SegmentTabs variante="bloque" opciones={opcionesEnlace} activa="a" />)

    const activa = screen.getByRole('link', { name: 'Identidad' })
    expect(activa).toHaveAttribute('aria-current', 'page')
    expect(activa).toHaveClass('bg-club', 'text-white', 'rounded-lg')
    expect(activa).not.toHaveClass('rounded-full')
    const inactiva = screen.getByRole('link', { name: 'General' })
    expect(inactiva).toHaveClass('text-ink')
    expect(inactiva).not.toHaveClass('border')
    expect(activa.parentElement).toHaveClass('bg-club/5')
    expect(activa.parentElement).not.toHaveClass('border')
  })

  // Feature #1072: pestañas por hijo de Familia, que navegan por `?deportista=`.
  it('variante subrayado con href: cada pestaña es un enlace y la activa lleva aria-current', () => {
    render(
      <SegmentTabs
        variante="subrayado"
        activa="ane"
        opciones={[
          { id: 'ane', etiqueta: 'Ane', href: '/familia?deportista=ane' },
          { id: 'jon', etiqueta: 'Jon', href: '/familia?deportista=jon' },
        ]}
      />
    )

    expect(screen.getByRole('link', { name: 'Ane' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Jon' })).toHaveAttribute('href', '/familia?deportista=jon')
    expect(screen.getByRole('link', { name: 'Jon' })).not.toHaveAttribute('aria-current')
  })
})
