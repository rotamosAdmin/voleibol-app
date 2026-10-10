import { describe, it, expect } from 'vitest'
import { validarDuracionEntrenamiento } from '@/lib/duracionEntrenamiento'

// Feature #674 (Ajustes › General): duración por defecto de un entrenamiento.

describe('validarDuracionEntrenamiento', () => {
  it.each([
    ['90', 90],
    [' 15 ', 15],
    [180, 180],
  ])('acepta %j', (entrada, minutos) => {
    expect(validarDuracionEntrenamiento(entrada)).toEqual({ ok: true, minutos })
  })

  it.each([
    ['', /Indica la duración/],
    [null, /Indica la duración/],
    ['90.5', /número entero/],
    ['-30', /número entero/],
    ['1e2', /número entero/],
    ['14', /entre 15 y 180 minutos/],
    [181, /entre 15 y 180 minutos/],
  ])('rechaza %j con un mensaje claro', (entrada, mensaje) => {
    const resultado = validarDuracionEntrenamiento(entrada)
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.error).toMatch(mensaje)
  })
})
