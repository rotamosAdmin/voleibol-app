import { describe, it, expect } from 'vitest'
import { cantidadDeTexto, validarBalonesAGuardar } from '@/lib/pabellones/tiposBalon'

describe('cantidadDeTexto', () => {
  it('vacío = sin configurar; 0 = configurado a cero', () => {
    expect(cantidadDeTexto('')).toBeNull()
    expect(cantidadDeTexto('  ')).toBeNull()
    expect(cantidadDeTexto('0')).toBe(0)
    expect(cantidadDeTexto('12')).toBe(12)
  })

  it.each(['-1', '1.5', '1e3', 'abc'])('rechaza %s', (texto) => {
    expect(cantidadDeTexto(texto)).toBeUndefined()
  })
})

describe('validarBalonesAGuardar', () => {
  it('acepta enteros no negativos y null', () => {
    expect(validarBalonesAGuardar({ v4000: 3, v5000: null })).toEqual({
      ok: true,
      valor: [['v4000', 3], ['v5000', null]],
    })
  })

  it.each([{ v4000: -1 }, { v4000: 1.5 }, { v4000: NaN }])('rechaza %j', (balones) => {
    expect(validarBalonesAGuardar(balones).ok).toBe(false)
  })

  it('rechaza un tipo que no está en el catálogo', () => {
    expect(validarBalonesAGuardar({ v9999: 1 })).toEqual({ ok: false, error: 'El tipo de balón «v9999» no existe.' })
  })
})
