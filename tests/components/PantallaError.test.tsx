import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PantallaError from '@/components/ui/PantallaError'
import EsqueletoCarga from '@/components/ui/EsqueletoCarga'

// Techdebt #900: pantalla de error compartida por los error.tsx y esqueleto de los loading.tsx.

describe('PantallaError', () => {
  it('muestra el mensaje en español y «Reintentar» llama a onReintentar', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const onReintentar = vi.fn()
    render(<PantallaError error={new Error('fallo')} onReintentar={onReintentar} />)

    expect(screen.getByText('No se ha podido cargar esta pantalla')).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reintentar' }))

    expect(onReintentar).toHaveBeenCalledTimes(1)
  })
})

describe('EsqueletoCarga', () => {
  it('se anuncia como estado de carga', () => {
    render(<EsqueletoCarga />)
    expect(screen.getByRole('status', { name: 'Cargando' })).toBeInTheDocument()
  })
})
