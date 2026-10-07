import { describe, it, expect } from 'vitest'
import { esConvocableEnPartido, type EquipoConvocatoria } from '@/lib/entrenador/convocablesOtrosEquipos'
import { categoriaDeClave } from '@/lib/clasificacionEquipos'

// Feature #630: reglas de la convocatoria puntual entre equipos.

function equipo(categoria: string, extra: Partial<EquipoConvocatoria> = {}): EquipoConvocatoria {
  return { tipoLiga: 'federado', categoria, genero: 'femenino', ...extra }
}

describe('esConvocableEnPartido', () => {
  it.each(['cadete', 'juvenil', 'junior', 'senior'])('Infantil → partido %s ✔', (categoriaPartido) => {
    expect(esConvocableEnPartido(equipo(categoriaPartido), equipo('infantil'))).toBe(true)
  })

  it('Infantil → partido Infantil de otro equipo ✘ (misma categoría, aunque sea otro equipo)', () => {
    expect(esConvocableEnPartido(equipo('infantil'), equipo('infantil'))).toBe(false)
  })

  it('Cadete → partido Infantil ✘ (categoría superior)', () => {
    expect(esConvocableEnPartido(equipo('infantil'), equipo('cadete'))).toBe(false)
  })

  it('Benjamín → partido Alevín ✔', () => {
    expect(esConvocableEnPartido(equipo('alevin'), equipo('benjamin'))).toBe(true)
  })

  it.each(['primera_nacional', 'superliga2', 'superliga1'])('Senior autonómica → partido %s (nacional) ✔', (categoriaPartido) => {
    expect(esConvocableEnPartido(equipo(categoriaPartido, { tipoLiga: 'nacional' }), equipo('senior'))).toBe(true)
  })

  it.each(['primera_nacional', 'superliga2', 'superliga1'])('Cadete → partido %s (nacional) ✔', (categoriaPartido) => {
    expect(esConvocableEnPartido(equipo(categoriaPartido, { tipoLiga: 'nacional' }), equipo('cadete'))).toBe(true)
  })

  it('dentro de la vía nacional: Superliga 2 → Superliga 1 ✔, Superliga 1 → Primera Nacional ✘', () => {
    const nacional = { tipoLiga: 'nacional' }
    expect(esConvocableEnPartido(equipo('superliga1', nacional), equipo('superliga2', nacional))).toBe(true)
    expect(esConvocableEnPartido(equipo('primera_nacional', nacional), equipo('superliga1', nacional))).toBe(false)
  })

  it('ADS ↔ federado ✘ en ambos sentidos', () => {
    expect(esConvocableEnPartido(equipo('cadete'), equipo('infantil', { tipoLiga: 'ads' }))).toBe(false)
    expect(esConvocableEnPartido(equipo('cadete', { tipoLiga: 'ads' }), equipo('infantil'))).toBe(false)
  })

  it('ADS con ADS y adultos con adultos ✔; adultos ↔ federado/ADS ✘', () => {
    expect(esConvocableEnPartido(equipo('cadete', { tipoLiga: 'ads' }), equipo('infantil', { tipoLiga: 'ads' }))).toBe(true)
    expect(esConvocableEnPartido(equipo('senior', { tipoLiga: 'adultos' }), equipo('junior', { tipoLiga: 'adultos' }))).toBe(true)
    expect(esConvocableEnPartido(equipo('senior', { tipoLiga: 'adultos' }), equipo('junior'))).toBe(false)
    expect(esConvocableEnPartido(equipo('senior'), equipo('junior', { tipoLiga: 'adultos' }))).toBe(false)
    expect(esConvocableEnPartido(equipo('senior', { tipoLiga: 'ads' }), equipo('junior', { tipoLiga: 'adultos' }))).toBe(false)
  })

  describe('género', () => {
    it('femenino ↔ masculino ✘', () => {
      expect(esConvocableEnPartido(equipo('cadete'), equipo('infantil', { genero: 'masculino' }))).toBe(false)
    })

    it('un partido mixto admite deportistas de cualquier género', () => {
      const mixto = equipo('cadete', { genero: 'mixto' })
      expect(esConvocableEnPartido(mixto, equipo('infantil', { genero: 'femenino' }))).toBe(true)
      expect(esConvocableEnPartido(mixto, equipo('infantil', { genero: 'masculino' }))).toBe(true)
      expect(esConvocableEnPartido(mixto, equipo('infantil', { genero: 'mixto' }))).toBe(true)
    })

    it('una deportista de equipo mixto solo va a partidos mixtos', () => {
      expect(esConvocableEnPartido(equipo('cadete'), equipo('infantil', { genero: 'mixto' }))).toBe(false)
      expect(esConvocableEnPartido(equipo('cadete', { genero: 'masculino' }), equipo('infantil', { genero: 'mixto' }))).toBe(false)
    })
  })

  it('sin tipo de liga, categoría o género en cualquiera de los dos equipos ✘', () => {
    expect(esConvocableEnPartido(equipo('cadete', { tipoLiga: null }), equipo('infantil'))).toBe(false)
    expect(esConvocableEnPartido(equipo('cadete'), equipo('infantil', { tipoLiga: null }))).toBe(false)
    expect(esConvocableEnPartido(equipo('cadete', { categoria: null }), equipo('infantil'))).toBe(false)
    expect(esConvocableEnPartido(equipo('cadete'), equipo('infantil', { categoria: null }))).toBe(false)
    expect(esConvocableEnPartido(equipo('cadete', { genero: null }), equipo('infantil'))).toBe(false)
    expect(esConvocableEnPartido(equipo('cadete'), equipo('infantil', { genero: null }))).toBe(false)
  })
})

describe('categoriaDeClave (nombres de competición de los proveedores)', () => {
  it.each([
    ['superliga2', 'superliga2'],
    ['superliga', 'superliga1'],
    ['primeranacional', 'primera_nacional'],
    ['primeradivisionnacional', 'primera_nacional'],
    ['benjamin', 'benjamin'],
    ['cadete', 'cadete'],
    ['copacam', null],
  ])('%s → %s', (clave, esperada) => {
    expect(categoriaDeClave(clave)).toBe(esperada)
  })
})
