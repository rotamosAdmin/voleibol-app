import { describe, it, expect } from 'vitest'
import { errorDuracionEntrenamiento, validarDuracionEntrenamiento } from '@/lib/duracionEntrenamiento'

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

// Techdebt #897: duración de un horario o puntual concretos (también el CHECK de la base).
describe('errorDuracionEntrenamiento', () => {
  it.each([1, 14, 90, 180])('acepta %j minutos', (minutos) => {
    expect(errorDuracionEntrenamiento(minutos)).toBeNull()
  })

  it.each([
    [0, /distinta de la hora de inicio/],
    [-30, /distinta de la hora de inicio/],
    [90.5, /distinta de la hora de inicio/],
    [181, /más de 3 horas/],
  ])('rechaza %j minutos', (minutos, mensaje) => {
    expect(errorDuracionEntrenamiento(minutos)).toMatch(mensaje)
  })
})
