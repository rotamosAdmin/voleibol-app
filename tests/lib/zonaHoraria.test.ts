import { describe, it, expect } from 'vitest'
import { sumarDias, primerDiaDelMes } from '@/lib/zonaHoraria'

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
