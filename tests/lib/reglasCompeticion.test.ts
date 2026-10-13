import { describe, it, expect } from 'vitest'
import {
  competicionTerminada,
  errorCompeticionTerminada,
  errorReglasCompeticion,
  opcionesSets,
  setsParaGanar,
  setsPorDefecto,
} from '@/lib/competiciones/reglasCompeticion'
import { esSincronizable } from '@/lib/temporadas/competicionesDeTemporada'

// Feature #764: modalidad, sets por partido y fecha de fin de una competición.
describe('reglasCompeticion', () => {
  it('pista a 5 (por defecto) o a 3; playa a 3; ambas sin número fijo', () => {
    expect(opcionesSets('pista')).toEqual([5, 3, null])
    expect(opcionesSets('playa')).toEqual([3, null])
    expect(setsPorDefecto('pista')).toBe(5)
    expect(setsPorDefecto('playa')).toBe(3)
  })

  it('sets para ganar: 3 a 5 sets, 2 a 3 sets, ninguno sin número fijo', () => {
    expect(setsParaGanar(5)).toBe(3)
    expect(setsParaGanar(3)).toBe(2)
    expect(setsParaGanar(null)).toBeNull()
  })

  it('valida modalidad, sets y fecha de fin', () => {
    expect(errorReglasCompeticion({ modalidad: 'pista', setsPorPartido: 5, fechaFin: null })).toBeNull()
    expect(errorReglasCompeticion({ modalidad: 'playa', setsPorPartido: null, fechaFin: '2027-05-31' })).toBeNull()
    expect(errorReglasCompeticion({ modalidad: 'playa', setsPorPartido: 5, fechaFin: null })).toMatch(/playa/)
    expect(errorReglasCompeticion({ modalidad: 'sala' as 'pista', setsPorPartido: 5, fechaFin: null })).toMatch(/modalidad/)
    expect(errorReglasCompeticion({ modalidad: 'pista', setsPorPartido: 4 as 5, fechaFin: null })).toMatch(/sets/)
    expect(errorReglasCompeticion({ modalidad: 'pista', setsPorPartido: 5, fechaFin: '31/05/2027' })).toMatch(/fecha de fin/)
  })

  it('la fecha de fin es inclusiva: terminada solo desde el día siguiente', () => {
    expect(competicionTerminada(null, '2027-06-01')).toBe(false)
    expect(competicionTerminada('2027-05-31', '2027-05-31')).toBe(false)
    expect(competicionTerminada('2027-05-31', '2027-06-01')).toBe(true)
  })

  it('el aviso de competición terminada da la fecha y cómo reabrirla', () => {
    expect(errorCompeticionTerminada('2027-05-31')).toMatch(/terminó el 31\/05\/2027.*fecha de fin/)
  })

  it('una competición terminada ya no es sincronizable', () => {
    expect(esSincronizable({ proveedorCode: 'fmvb', terminada: false })).toBe(true)
    expect(esSincronizable({ proveedorCode: 'fmvb', terminada: true })).toBe(false)
    expect(esSincronizable({ proveedorCode: 'manual', terminada: false })).toBe(false)
  })
})
