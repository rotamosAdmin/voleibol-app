import { describe, it, expect } from 'vitest'
import {
  calcularEdad,
  formatearFechaNacimiento,
  interpretarFechaNacimiento,
  puedeTenerCuentaPropia,
} from '@/lib/fechaNacimiento'

const HOY = '2026-10-03'

describe('interpretarFechaNacimiento', () => {
  it('solo el año se guarda como 31/12 de ese año', () => {
    expect(interpretarFechaNacimiento('2012', HOY)).toEqual({ fecha: { fechaISO: '2012-12-31', soloAnio: true }, error: null })
  })

  it('la fecha completa se guarda tal cual, admitiendo día y mes de una cifra', () => {
    expect(interpretarFechaNacimiento(' 1/7/2012 ', HOY)).toEqual({ fecha: { fechaISO: '2012-07-01', soloAnio: false }, error: null })
  })

  it('vacío es válido: la fecha es opcional (feature #622)', () => {
    expect(interpretarFechaNacimiento('  ', HOY)).toEqual({ fecha: null, error: null })
  })

  it.each([
    ['2012-07-01', /año \(2012\) o fecha completa/],
    ['12', /año \(2012\) o fecha completa/],
    ['31/02/2012', /no existe/],
    ['01/01/2027', /futura/],
    ['04/10/2026', /futura/],
    ['1899', /anterior a 1900/],
  ])('rechaza "%s"', (texto, error) => {
    const resultado = interpretarFechaNacimiento(texto, HOY)
    expect(resultado.fecha).toBeNull()
    expect(resultado.error).toMatch(error)
  })
})

describe('regla de los 14 años (ejemplos de la issue #579)', () => {
  it('"2012" cumple 14 el 31/12/2026', () => {
    const { fecha } = interpretarFechaNacimiento('2012', HOY)
    expect(puedeTenerCuentaPropia(fecha!.fechaISO, false, '2026-12-30')).toBe(false)
    expect(puedeTenerCuentaPropia(fecha!.fechaISO, false, '2026-12-31')).toBe(true)
  })

  it('"01/07/2012" cumple 14 el 01/07/2026', () => {
    const { fecha } = interpretarFechaNacimiento('01/07/2012', HOY)
    expect(puedeTenerCuentaPropia(fecha!.fechaISO, false, '2026-06-30')).toBe(false)
    expect(puedeTenerCuentaPropia(fecha!.fechaISO, false, '2026-07-01')).toBe(true)
  })

  it('sin fecha cuenta como menor', () => {
    expect(puedeTenerCuentaPropia(null, false, HOY)).toBe(false)
  })

  it('sin fecha pero con "Ha cumplido 14 años" puede tener cuenta (feature #622)', () => {
    expect(puedeTenerCuentaPropia(null, true, HOY)).toBe(true)
  })

  it('con fecha manda la fecha, aunque se declare mayor de 14', () => {
    expect(puedeTenerCuentaPropia('2015-12-31', true, HOY)).toBe(false)
  })

  it('calcularEdad no suma el año hasta el día del cumpleaños', () => {
    expect(calcularEdad('2010-10-04', HOY)).toBe(15)
    expect(calcularEdad('2010-10-03', HOY)).toBe(16)
  })
})

describe('formatearFechaNacimiento', () => {
  it('con solo el año muestra "2012", no "31/12/2012"', () => {
    expect(formatearFechaNacimiento('2012-12-31', true)).toBe('2012')
  })

  it('con fecha completa muestra dd/mm/aaaa', () => {
    expect(formatearFechaNacimiento('2012-07-01', false)).toBe('01/07/2012')
  })
})
