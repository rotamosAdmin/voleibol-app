import { describe, it, expect } from 'vitest'
import {
  construirFechaHora,
  construirFechaHoraDeHoy,
  diaSemanaDe,
  esZonaHorariaValida,
  etiquetaZonaClub,
  fechaHoyEnZonaClub,
  horaAhoraEnZonaClub,
  opcionesZonaHoraria,
  primerDiaDelMes,
  sumarDias,
} from '@/lib/zonaHoraria'

// Regresión del techdebt #410 (auditoría #402, Fase 2): sumarDias/primerDiaDelMes
// estaban duplicadas byte-idénticas en 8 archivos sin ninguna versión canónica.
// Este test protege la única implementación que queda en lib/zonaHoraria.ts
// contra que alguien reintroduzca una copia divergente (el mismo patrón que
// causó el bugfix #394 en 8 sitios a la vez).

describe('sumarDias', () => {
  it('cruza el fin de mes', () => {
    expect(sumarDias('2026-01-31', 1)).toBe('2026-02-01')
  })

  it('cruza el fin de año', () => {
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('resta días cruzando el mes hacia atrás', () => {
    expect(sumarDias('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('respeta el 29 de febrero en año bisiesto', () => {
    expect(sumarDias('2028-02-28', 1)).toBe('2028-02-29')
    expect(sumarDias('2028-02-29', 1)).toBe('2028-03-01')
  })

  it('no se desplaza al cruzar el cambio de CET a CEST (adelanto de reloj)', () => {
    // Madrid adelanta el reloj la noche del 2026-03-28 al 2026-03-29.
    expect(sumarDias('2026-03-28', 1)).toBe('2026-03-29')
  })

  it('no se desplaza al cruzar el cambio de CEST a CET (atraso de reloj)', () => {
    // Madrid atrasa el reloj la noche del 2026-10-24 al 2026-10-25.
    expect(sumarDias('2026-10-24', 1)).toBe('2026-10-25')
    expect(sumarDias('2026-10-20', 7)).toBe('2026-10-27')
  })
})

describe('primerDiaDelMes', () => {
  it('devuelve el día 01 del mismo mes', () => {
    expect(primerDiaDelMes('2026-06-15')).toBe('2026-06-01')
  })

  it('funciona en el último día del año', () => {
    expect(primerDiaDelMes('2026-12-31')).toBe('2026-12-01')
  })
})

// Feature #720: la zona del club es configurable. Las funciones reciben la
// zona y no dependen de la del proceso (la suite corre con TZ=UTC).
describe('zona horaria del club', () => {
  it('construirFechaHora usa el desfase de la zona en esa fecha (verano e invierno)', () => {
    expect(construirFechaHora('Europe/Madrid', '2026-07-15', '18:00')).toBe('2026-07-15T18:00:00+02:00')
    expect(construirFechaHora('Europe/Madrid', '2026-12-15', '18:00')).toBe('2026-12-15T18:00:00+01:00')
    expect(construirFechaHora('Atlantic/Canary', '2026-07-15', '18:00')).toBe('2026-07-15T18:00:00+01:00')
    expect(construirFechaHora('Atlantic/Canary', '2026-12-15', '18:00')).toBe('2026-12-15T18:00:00+00:00')
    expect(construirFechaHora('America/Argentina/Buenos_Aires', '2026-07-15', '18:00')).toBe('2026-07-15T18:00:00-03:00')
    expect(construirFechaHora('Asia/Kolkata', '2026-07-15', '18:00')).toBe('2026-07-15T18:00:00+05:30')
  })

  it('fechaHoyEnZonaClub da el día de calendario de la zona, no el de UTC', () => {
    const instante = new Date('2026-07-15T23:30:00Z')
    expect(fechaHoyEnZonaClub('Europe/Madrid', instante)).toEqual({ fechaISO: '2026-07-16', diaSemana: 4 })
    expect(fechaHoyEnZonaClub('Atlantic/Canary', instante)).toEqual({ fechaISO: '2026-07-16', diaSemana: 4 })
    expect(fechaHoyEnZonaClub('America/Argentina/Buenos_Aires', instante)).toEqual({ fechaISO: '2026-07-15', diaSemana: 3 })
  })

  it('horaAhoraEnZonaClub y construirFechaHoraDeHoy, en la zona dada', () => {
    const instante = new Date('2026-07-15T16:05:00Z')
    expect(horaAhoraEnZonaClub('Europe/Madrid', instante)).toBe('18:05')
    expect(horaAhoraEnZonaClub('Atlantic/Canary', instante)).toBe('17:05')
    expect(construirFechaHoraDeHoy('Atlantic/Canary', '09:00', instante)).toBe('2026-07-15T09:00:00+01:00')
  })

  it('etiquetaZonaClub muestra la zona con su desfase del momento', () => {
    expect(etiquetaZonaClub('Atlantic/Canary', new Date('2026-07-15T12:00:00Z'))).toBe('Atlantic/Canary (GMT+01:00)')
    expect(etiquetaZonaClub('Atlantic/Canary', new Date('2026-12-15T12:00:00Z'))).toBe('Atlantic/Canary (GMT+00:00)')
  })

  it('esZonaHorariaValida solo admite identificadores que entiende Intl', () => {
    expect(esZonaHorariaValida('Atlantic/Canary')).toBe(true)
    expect(esZonaHorariaValida('UTC')).toBe(true)
    expect(esZonaHorariaValida('Marte/Olimpo')).toBe(false)
    expect(esZonaHorariaValida('')).toBe(false)
    expect(esZonaHorariaValida(' Europe/Madrid')).toBe(false)
  })

  it('opcionesZonaHoraria lista las zonas con su etiqueta e incluye la actual aunque Intl no la liste', () => {
    const referencia = new Date('2026-07-15T12:00:00Z')
    const opciones = opcionesZonaHoraria('Europe/Madrid', referencia)
    expect(opciones).toContainEqual({ valor: 'Atlantic/Canary', etiqueta: 'Atlantic/Canary (GMT+01:00)' })
    expect(opciones.filter((o) => o.valor === 'Europe/Madrid')).toHaveLength(1)
    expect(opcionesZonaHoraria('Etc/GMT-3', referencia)[0]).toEqual({ valor: 'Etc/GMT-3', etiqueta: 'Etc/GMT-3 (GMT+03:00)' })
  })
})

describe('diaSemanaDe', () => {
  it('da el día de la semana de una fecha de calendario (0 = domingo)', () => {
    expect(diaSemanaDe('2026-10-18')).toBe(0)
    expect(diaSemanaDe('2026-10-19')).toBe(1)
    expect(diaSemanaDe('2026-10-24')).toBe(6)
    expect(diaSemanaDe('2026-03-29')).toBe(0) // cambio de hora
  })
})
