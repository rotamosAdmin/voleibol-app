import { describe, it, expect } from 'vitest'
import {
  claveNombre,
  describirPersonaNombreParecido,
  distanciaHasta,
  nombresParecidos,
  personasNombreParecido,
} from '@/lib/personas/posiblesDuplicados'

// Bugfix #668: detección de una persona que ya existe al dar de alta un
// deportista — igual o casi igual (erratas), sin tildes ni mayúsculas.

describe('claveNombre', () => {
  it('quita tildes, mayúsculas y espacios repetidos', () => {
    expect(claveNombre('  Lucía   MARTÍN Pérez ')).toBe('lucia martin perez')
  })
})

describe('distanciaHasta', () => {
  it('cuenta letras de más, de menos y cambiadas', () => {
    expect(distanciaHasta('carrillo', 'carrillo', 2)).toBe(0)
    expect(distanciaHasta('carrillo', 'carrilllo', 2)).toBe(1)
    expect(distanciaHasta('carrillo', 'carillo', 2)).toBe(1)
    expect(distanciaHasta('perez', 'peres', 2)).toBe(1)
    expect(distanciaHasta('perez gomez', 'peres gomes', 2)).toBe(2)
  })

  it('devuelve null en cuanto supera el máximo', () => {
    expect(distanciaHasta('paula carrillo bernal', 'paula galindo olalla', 2)).toBeNull()
    expect(distanciaHasta('ana', 'anabel', 2)).toBeNull()
    expect(distanciaHasta('abc', 'xyz', 2)).toBeNull()
  })
})

describe('nombresParecidos', () => {
  it('admite hasta 2 diferencias', () => {
    expect(nombresParecidos('paula carrillo bernal', 'paula carrilllo bernal')).toBe(true)
    expect(nombresParecidos('paula carrillo bernal', 'paula carillo bernall')).toBe(true)
    expect(nombresParecidos('paula carrillo bernal', 'paula carillo bernall o')).toBe(false)
  })
})

describe('personasNombreParecido', () => {
  const personas = [
    { id: '1', nombre: 'Paula Carrilllo Bernal', roles: ['entrenador' as const], clave: claveNombre('Paula Carrilllo Bernal') },
    { id: '2', nombre: 'Paula Galindo Olalla', roles: ['deportista' as const], clave: claveNombre('Paula Galindo Olalla') },
  ]

  it('devuelve solo las parecidas, sin la clave', () => {
    expect(personasNombreParecido(personas, { nombrePila: 'PAULA', primerApellido: 'Carrillo', segundoApellido: 'Bernal' })).toEqual([
      { id: '1', nombre: 'Paula Carrilllo Bernal', roles: ['entrenador'] },
    ])
  })

  it('describe la persona con sus roles', () => {
    expect(describirPersonaNombreParecido({ id: '1', nombre: 'Paula Carrillo Bernal', roles: ['entrenador', 'tutor'] })).toBe(
      'Paula Carrillo Bernal (entrenador, tutor)'
    )
    expect(describirPersonaNombreParecido({ id: '1', nombre: 'Paula Carrillo Bernal', roles: [] })).toBe('Paula Carrillo Bernal')
  })
})
