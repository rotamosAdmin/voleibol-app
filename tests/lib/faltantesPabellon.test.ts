import { describe, it, expect } from 'vitest'
import { faltantesDeCancha, resumenFaltantesPabellon } from '@/lib/pabellones/faltantes'

function cancha(o: Partial<Parameters<typeof faltantesDeCancha>[0]> = {}) {
  return {
    id: 'c1',
    nombre: 'Cancha 1',
    balones_v4000: 10,
    balones_v5000: 0,
    disponiblesV4000: 10,
    disponiblesV5000: 0,
    ...o,
  }
}

describe('faltantesDeCancha', () => {
  it('no devuelve nada si hay todos los balones asignados', () => {
    expect(faltantesDeCancha(cancha())).toEqual([])
  })

  it('detecta el tipo con menos disponibles que asignados', () => {
    expect(faltantesDeCancha(cancha({ disponiblesV4000: 8 }))).toEqual([
      { canchaId: 'c1', canchaNombre: 'Cancha 1', tipo: 'V4000', asignados: 10, disponibles: 8, faltan: 2 },
    ])
  })

  it('detecta los dos tipos a la vez', () => {
    const r = faltantesDeCancha(cancha({ balones_v5000: 4, disponiblesV4000: 9, disponiblesV5000: 1 }))
    expect(r.map((f) => [f.tipo, f.faltan])).toEqual([
      ['V4000', 1],
      ['V5000', 3],
    ])
  })
})

describe('resumenFaltantesPabellon', () => {
  it('cuenta canchas afectadas (una sola vez) y balones faltantes', () => {
    const r = resumenFaltantesPabellon([
      cancha({ id: 'a', balones_v5000: 4, disponiblesV4000: 9, disponiblesV5000: 1 }),
      cancha({ id: 'b' }),
      cancha({ id: 'c', disponiblesV4000: 5 }),
    ])
    expect(r.canchasAfectadas).toBe(2)
    expect(r.balonesFaltantes).toBe(1 + 3 + 5)
    expect(r.faltantes).toHaveLength(3)
  })

  it('sin canchas, sin faltantes', () => {
    expect(resumenFaltantesPabellon([])).toEqual({ faltantes: [], canchasAfectadas: 0, balonesFaltantes: 0 })
  })
})
