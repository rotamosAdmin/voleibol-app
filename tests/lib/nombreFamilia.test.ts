import { describe, it, expect } from 'vitest'
import { apellidoDeTutor, nombreAgregadoFamilia } from '@/lib/familia/nombreFamilia'

describe('apellidoDeTutor', () => {
  it('toma la última palabra del nombre completo', () => {
    expect(apellidoDeTutor('Marta García López')).toBe('López')
  })

  it('devuelve el nombre completo si es una sola palabra', () => {
    expect(apellidoDeTutor('Marta')).toBe('Marta')
  })
})

describe('nombreAgregadoFamilia', () => {
  it('con un tutor, usa solo su apellido', () => {
    expect(nombreAgregadoFamilia(['Marta García'])).toBe('Familia García')
  })

  it('con dos tutores, combina el apellido de cada uno', () => {
    expect(nombreAgregadoFamilia(['Marta García', 'Antonio López'])).toBe('Familia García López')
  })

  it('con más de dos tutores, usa solo los dos primeros', () => {
    expect(nombreAgregadoFamilia(['Marta García', 'Antonio López', 'Sonia Ruiz'])).toBe('Familia García López')
  })

  it('sin tutores, devuelve un texto de fallback', () => {
    expect(nombreAgregadoFamilia([])).toBe('Familia sin tutores')
  })
})
