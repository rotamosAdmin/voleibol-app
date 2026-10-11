import { describe, it, expect } from 'vitest'
import { estadoTemporada, formatoFechaSolo, validarDatosTemporada, primerErrorTemporada } from '@/lib/temporadas/datosTemporada'

describe('validarDatosTemporada (feature #749)', () => {
  it('sin errores con nombre y fechas en orden (fin igual a inicio vale)', () => {
    expect(validarDatosTemporada({ nombre: '2026/2027', fechaInicio: '2026-09-01', fechaFin: '2027-06-30' })).toEqual({})
    expect(validarDatosTemporada({ nombre: 'Un día', fechaInicio: '2026-09-01', fechaFin: '2026-09-01' })).toEqual({})
  })

  it('un error por campo: nombre en blanco y fechas vacías', () => {
    expect(validarDatosTemporada({ nombre: '  ', fechaInicio: '', fechaFin: '' })).toEqual({
      nombre: 'Indica el nombre de la temporada.',
      fechaInicio: 'Indica la fecha de inicio.',
      fechaFin: 'Indica la fecha de fin.',
    })
  })

  it('fin anterior al inicio, junto a la fecha de fin', () => {
    expect(validarDatosTemporada({ nombre: 'X', fechaInicio: '2027-06-30', fechaFin: '2026-09-01' })).toEqual({
      fechaFin: 'La fecha de fin no puede ser anterior a la de inicio.',
    })
    expect(primerErrorTemporada({ nombre: 'X', fechaInicio: '2027-06-30', fechaFin: '2026-09-01' })).toBe(
      'La fecha de fin no puede ser anterior a la de inicio.'
    )
  })
})

describe('formatoFechaSolo / estadoTemporada', () => {
  it('formatea dd/mm/aaaa sin pasar por Date', () => {
    expect(formatoFechaSolo('2025-09-01')).toBe('01/09/2025')
  })

  it('cerrada prevalece sobre activa', () => {
    expect(estadoTemporada({ activa: true, cerrada: true })).toBe('Cerrada')
    expect(estadoTemporada({ activa: true, cerrada: false })).toBe('Activa')
    expect(estadoTemporada({ activa: false, cerrada: false })).toBe('Inactiva')
  })
})
