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

  it('un tipo con cantidad esperada 0 no falta, aunque se haya perdido alguno', () => {
    expect(faltantesDeCancha(cancha({ balones: { v4000: 0 }, disponibles: { v4000: 0 } }))).toEqual([])
    expect(faltantesDeCancha(cancha({ balones: { v4000: 0 }, disponibles: { v4000: -2 } }))).toEqual([])
  })

  it('con cero disponibles falta todo lo esperado', () => {
    const r = faltantesDeCancha(cancha({ disponibles: { v4000: 0 } }))
    expect(r.map((f) => [f.disponibles, f.faltan])).toEqual([[0, 10]])
  })

  it('más disponibles que esperados no es un faltante', () => {
    expect(faltantesDeCancha(cancha({ disponibles: { v4000: 12 } }))).toEqual([])
  })

  it('la incidencia desaparece cuando la disponibilidad vuelve a coincidir', () => {
    expect(faltantesDeCancha(cancha({ disponibles: { v4000: 7 } }))).toHaveLength(1)
    expect(faltantesDeCancha(cancha({ disponibles: { v4000: 10 } }))).toEqual([])
  })

  it('un tipo con cantidad esperada pero sin dato de disponibles no se da por faltante', () => {
    expect(faltantesDeCancha(cancha({ balones: { v4000: 10, v5000: 4 }, disponibles: { v4000: 10 } }))).toEqual([])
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

// Feature #847: la página calcula disponibles = asignados − perdidos (lo perdido
// sale de entrenamientos y partidos, no de la cantidad esperada). Cambiar la
// cantidad esperada no toca lo perdido: lo que falta sigue siendo lo perdido.
describe('cantidad esperada frente a disponibilidad real', () => {
  const perdidos = 2
  it.each([4, 10, 20])('con %i esperados y 2 perdidos, faltan 2', (asignados) => {
    const r = faltantesDeCancha(cancha({ balones: { v4000: asignados }, disponibles: { v4000: asignados - perdidos } }))
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ asignados, disponibles: asignados - perdidos, faltan: perdidos })
  })

  it('sin pérdidas, subir o bajar lo esperado no genera faltantes', () => {
    for (const asignados of [1, 10, 50]) {
      expect(faltantesDeCancha(cancha({ balones: { v4000: asignados }, disponibles: { v4000: asignados } }))).toEqual([])
    }
  })
})
