import { describe, it, expect } from 'vitest'
import { nombreAgregadoFamilia } from '@/lib/familia/nombreFamilia'

describe('nombreAgregadoFamilia', () => {
  it('un tutor: "Familia" + su primer apellido', () => {
    expect(nombreAgregadoFamilia(['García'])).toBe('Familia García')
  })

  it('dos tutores: los dos primeros apellidos', () => {
    expect(nombreAgregadoFamilia(['García', 'López'])).toBe('Familia García López')
  })

  it('más de dos tutores: solo los dos primeros', () => {
    expect(nombreAgregadoFamilia(['García', 'López', 'Ruiz'])).toBe('Familia García López')
  })

  it('apellido compuesto con partícula: entero (feature #144)', () => {
    expect(nombreAgregadoFamilia(['de la Fuente'])).toBe('Familia de la Fuente')
  })

  it('sin tutores', () => {
    expect(nombreAgregadoFamilia([])).toBe('Familia sin tutores')
  })
})
