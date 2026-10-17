import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import CamposBalones, { balonesDeTextos, textosDeBalones } from '@/app/admin/pabellones/CamposBalones'

// Catálogo ampliado con un tipo ficticio: la pantalla no debe depender de una
// lista de campos rígida (feature #847, extensibilidad de #845).
vi.mock('@/lib/pabellones/tiposBalon', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/pabellones/tiposBalon')>()
  return {
    ...real,
    TIPOS_BALON: [...real.TIPOS_BALON, { id: 'beach', etiqueta: 'Beach' }],
  }
})

describe('CamposBalones', () => {
  it('pinta un campo por cada tipo del catálogo, incluido uno añadido después', () => {
    render(<CamposBalones idPrefix="x" textos={{}} onCambio={vi.fn()} />)
    expect(screen.getByLabelText('Balones V4000')).toBeInTheDocument()
    expect(screen.getByLabelText('Balones V5000')).toBeInTheDocument()
    expect(screen.getByLabelText('Balones Beach')).toBeInTheDocument()
  })

  it('los campos son numéricos, enteros, desde 0 y vacíos = «Sin configurar»', () => {
    render(<CamposBalones idPrefix="x" textos={{}} onCambio={vi.fn()} />)
    const campo = screen.getByLabelText('Balones V4000')
    expect(campo).toHaveAttribute('type', 'number')
    expect(campo).toHaveAttribute('min', '0')
    expect(campo).toHaveAttribute('step', '1')
    expect(campo).toHaveAttribute('placeholder', 'Sin configurar')
    expect(campo).toHaveValue(null)
  })

  it('avisa del tipo y el texto al escribir', async () => {
    const onCambio = vi.fn()
    render(<CamposBalones idPrefix="x" textos={{}} onCambio={onCambio} />)
    await userEvent.type(screen.getByLabelText('Balones Beach'), '7')
    expect(onCambio).toHaveBeenCalledWith('beach', '7')
  })

  it('el error se asocia al primer campo con aria-invalid', () => {
    render(<CamposBalones idPrefix="x" textos={{}} onCambio={vi.fn()} error="Cantidad no válida" />)
    expect(screen.getByText('Cantidad no válida')).toBeInTheDocument()
    expect(screen.getByLabelText('Balones V4000')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Balones V5000')).not.toHaveAttribute('aria-invalid')
  })

  it('deshabilitado bloquea todos los campos', () => {
    render(<CamposBalones idPrefix="x" textos={{}} onCambio={vi.fn()} deshabilitado />)
    for (const nombre of ['Balones V4000', 'Balones V5000', 'Balones Beach']) {
      expect(screen.getByLabelText(nombre)).toBeDisabled()
    }
  })
})

describe('balonesDeTextos / textosDeBalones', () => {
  it('válidos: vacío = null, 0 = 0 y enteros tal cual, para todos los tipos del catálogo', () => {
    expect(balonesDeTextos({ v4000: '10', v5000: '0' })).toEqual({ ok: true, valor: { v4000: 10, v5000: 0, beach: null } })
    expect(balonesDeTextos({})).toEqual({ ok: true, valor: { v4000: null, v5000: null, beach: null } })
  })

  it.each([['-1'], ['1.5'], ['1,5'], ['abc'], ['1e3']])('«%s» no es una cantidad válida y nombra el tipo', (texto) => {
    const r = balonesDeTextos({ v4000: '3', v5000: texto })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/^V5000: /)
  })

  it('textosDeBalones es la inversa para lo configurado', () => {
    expect(textosDeBalones({ v4000: 0, v5000: 4 })).toEqual({ v4000: '0', v5000: '4' })
  })
})
