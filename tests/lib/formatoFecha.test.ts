import { describe, it, expect } from 'vitest'
import {
  diaHora,
  diaMesCorto,
  diaMesHora,
  fechaCorta,
  fechaCortaDeDia,
  fechaHoraCompleta,
  fechaLarga,
  fechaLargaDeDia,
  fechaMediana,
  fechaNumerica,
  fechaVersion,
  formatearDiaCalendario,
  formatoFecha,
  horaConSegundos,
  horaEnZona,
  partesFechaCaja,
  rangoSemana,
} from '@/lib/formatoFecha'

// lib/formatoFecha.ts es el único punto de formateo de fechas (feature #720,
// punto 1 de #910). La suite corre con TZ=UTC, como Vercel: si algún helper
// usara la zona del proceso, estas horas saldrían en UTC.

const MADRID = 'Europe/Madrid'
const CANARIAS = 'Atlantic/Canary'
// Domingo 18/10/2026 08:30 UTC: 10:30 en Madrid (CEST), 09:30 en Canarias.
const INSTANTE = '2026-10-18T08:30:05Z'

describe('instantes en la zona del club', () => {
  it('formatoFecha, fechaCorta, fechaNumerica y fechaHoraCompleta', () => {
    expect(formatoFecha(INSTANTE, MADRID)).toBe('18/10/2026, 10:30')
    expect(formatoFecha(INSTANTE, CANARIAS)).toBe('18/10/2026, 09:30')
    expect(formatoFecha(null, MADRID)).toBe('Nunca')
    expect(fechaCorta(INSTANTE, MADRID)).toBe('18/10/2026')
    expect(fechaNumerica('2026-03-08T08:30:00Z', MADRID)).toBe('8/3/2026')
    expect(fechaHoraCompleta(INSTANTE, CANARIAS)).toBe('18/10/2026, 9:30:05')
  })

  it('horas', () => {
    expect(horaEnZona(INSTANTE, MADRID)).toBe('10:30')
    expect(horaEnZona(new Date(INSTANTE), CANARIAS)).toBe('09:30')
    expect(horaConSegundos(INSTANTE, CANARIAS)).toBe('09:30:05')
  })

  it('fechas con texto', () => {
    expect(fechaLarga(INSTANTE, MADRID)).toBe('Domingo, 18 de octubre de 2026')
    expect(fechaLarga(INSTANTE, MADRID, { conAnio: false })).toBe('Domingo, 18 de octubre')
    expect(fechaVersion(INSTANTE, MADRID)).toBe('18 de octubre de 2026')
    expect(fechaMediana(INSTANTE, MADRID)).toBe('18 oct 2026')
    expect(diaMesHora(INSTANTE, CANARIAS)).toBe('18/10, 09:30')
    expect(diaHora(INSTANTE, MADRID)).toBe('dom, 18 oct · 10:30')
  })

  it('el día depende de la zona cerca de medianoche', () => {
    // 23:30 UTC del 17: ya es 18 en Madrid y Canarias, todavía 17 en Buenos Aires.
    const noche = '2026-10-17T23:30:00Z'
    expect(fechaCorta(noche, MADRID)).toBe('18/10/2026')
    expect(fechaCorta(noche, CANARIAS)).toBe('18/10/2026')
    expect(fechaCorta(noche, 'America/Argentina/Buenos_Aires')).toBe('17/10/2026')
  })

  it('partesFechaCaja: la caja de fecha de los partidos', () => {
    expect(partesFechaCaja(INSTANTE, MADRID)).toEqual({ diaSemana: 'DOM', dia: '18', mes: 'OCT', hora: '10:30' })
    expect(partesFechaCaja('2026-10-04T08:30:00Z', CANARIAS, { diaNumerico: true })).toEqual({ diaSemana: 'DOM', dia: '4', mes: 'OCT', hora: '09:30' })
  })
})

describe('fechas de calendario, sin zona', () => {
  it('no cambian de día en ninguna zona del proceso', () => {
    expect(diaMesCorto('2026-10-06')).toBe('6 oct')
    expect(rangoSemana('2026-10-05', '2026-10-11')).toBe('5 oct – 11 oct')
    expect(fechaLargaDeDia('2026-10-20')).toBe('Martes, 20 de octubre de 2026')
    expect(fechaLargaDeDia('2026-10-20', { conAnio: false })).toBe('Martes, 20 de octubre')
    expect(fechaCortaDeDia('2026-10-05')).toBe('05/10/2026')
    expect(fechaCortaDeDia('2026-10-05T10:00:00+02:00')).toBe('05/10/2026')
    expect(formatearDiaCalendario('2026-10-01', { month: 'long', year: 'numeric' })).toBe('octubre de 2026')
  })
})
