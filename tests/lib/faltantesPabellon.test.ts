import { describe, it, expect } from 'vitest'
import { faltantesDeCancha, resumenFaltantesPabellon } from '@/lib/pabellones/faltantes'

function cancha(o: Partial<Parameters<typeof faltantesDeCancha>[0]> = {}) {
  return {
    id: 'c1',
    nombre: 'Cancha 1',
    balones: { v4000: 10 } as Record<string, number>,
    disponibles: { v4000: 10 } as Record<string, number>,
    ...o,
  }
}

describe('faltantesDeCancha', () => {
  it('no devuelve nada si hay todos los balones asignados', () => {
    expect(faltantesDeCancha(cancha())).toEqual([])
  })

  it('detecta el tipo con menos disponibles que asignados', () => {
    expect(faltantesDeCancha(cancha({ disponibles: { v4000: 8 } }))).toEqual([
      { canchaId: 'c1', canchaNombre: 'Cancha 1', tipo: 'V4000', asignados: 10, disponibles: 8, faltan: 2 },
    ])
  })

  it('un tipo sin configurar no se vigila, aunque se haya perdido alguno', () => {
    expect(faltantesDeCancha(cancha({ balones: {}, disponibles: { v4000: -2 } }))).toEqual([])
  })

  it('un tipo configurado a 0 no falta mientras no se pierda ninguno', () => {
    expect(faltantesDeCancha(cancha({ balones: { v4000: 0 }, disponibles: { v4000: 0 } }))).toEqual([])
  })

  it('detecta los dos tipos a la vez', () => {
    const r = faltantesDeCancha(cancha({ balones: { v4000: 10, v5000: 4 }, disponibles: { v4000: 9, v5000: 1 } }))
    expect(r.map((f) => [f.tipo, f.faltan])).toEqual([
      ['V4000', 1],
      ['V5000', 3],
    ])
  })
})

describe('resumenFaltantesPabellon', () => {
  it('cuenta canchas afectadas (una sola vez) y balones faltantes', () => {
    const r = resumenFaltantesPabellon([
      cancha({ id: 'a', balones: { v4000: 10, v5000: 4 }, disponibles: { v4000: 9, v5000: 1 } }),
      cancha({ id: 'b' }),
      cancha({ id: 'c', disponibles: { v4000: 5 } }),
    ])
    expect(r.canchasAfectadas).toBe(2)
    expect(r.balonesFaltantes).toBe(1 + 3 + 5)
    expect(r.faltantes).toHaveLength(3)
  })

  it('sin canchas, sin faltantes', () => {
    expect(resumenFaltantesPabellon([])).toEqual({ faltantes: [], canchasAfectadas: 0, balonesFaltantes: 0 })
  })
})
