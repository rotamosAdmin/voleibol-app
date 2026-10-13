import { describe, it, expect } from 'vitest'
import { corregirActaIrregular, esActaIrregular } from '@/lib/competiciones/actaIrregular'

// Feature #769: partido "finalizado" en el que ningún equipo ha ganado los
// sets necesarios — feature #764: según los sets de la competición.
describe('esActaIrregular', () => {
  describe('a 5 sets', () => {
    it('finalizado 0-0 es irregular', () => {
      expect(esActaIrregular({ externalId: '1', estado: 'finalizado', setsFavor: 0, setsContra: 0 }, 5)).toBe(true)
    })

    it('finalizado 2-1 es irregular', () => {
      expect(esActaIrregular({ externalId: '1', estado: 'finalizado', setsFavor: 2, setsContra: 1 }, 5)).toBe(true)
    })

    it('finalizado con un equipo a 3 sets es regular', () => {
      expect(esActaIrregular({ externalId: '1', estado: 'finalizado', setsFavor: 3, setsContra: 0 }, 5)).toBe(false)
      expect(esActaIrregular({ externalId: '1', estado: 'finalizado', setsFavor: 2, setsContra: 3 }, 5)).toBe(false)
    })
  })

  describe('a 3 sets', () => {
    it('finalizado con un equipo a 2 sets es regular', () => {
      expect(esActaIrregular({ externalId: '1', estado: 'finalizado', setsFavor: 2, setsContra: 1 }, 3)).toBe(false)
      expect(esActaIrregular({ externalId: '1', estado: 'finalizado', setsFavor: 0, setsContra: 2 }, 3)).toBe(false)
    })

    it('finalizado 1-1 es irregular', () => {
      expect(esActaIrregular({ externalId: '1', estado: 'finalizado', setsFavor: 1, setsContra: 1 }, 3)).toBe(true)
    })
  })

  it('sin número fijo de sets (amistosos) no se juzga', () => {
    expect(esActaIrregular({ externalId: '1', estado: 'finalizado', setsFavor: 0, setsContra: 0 }, null)).toBe(false)
    expect(esActaIrregular({ externalId: '1', estado: 'finalizado', setsFavor: 1, setsContra: 0 }, null)).toBe(false)
  })

  it('sin marcador del proveedor (CSV, manual) no se juzga', () => {
    expect(esActaIrregular({ externalId: '1', estado: 'finalizado' }, 5)).toBe(false)
    expect(esActaIrregular({ externalId: '1', estado: 'finalizado', setsFavor: null, setsContra: null }, 5)).toBe(false)
  })

  it('un partido no finalizado nunca es irregular', () => {
    expect(esActaIrregular({ externalId: '1', estado: 'confirmado', setsFavor: 0, setsContra: 0 }, 5)).toBe(false)
  })
})

describe('corregirActaIrregular', () => {
  it('pasa el acta irregular a confirmado y sin marcador', () => {
    expect(
      corregirActaIrregular({ externalId: '1', estado: 'finalizado', setsFavor: 0, setsContra: 0, detalleSets: [] }, 5)
    ).toEqual({ externalId: '1', estado: 'confirmado' })
  })

  it('deja igual un resultado regular', () => {
    const regular = { externalId: '1', estado: 'finalizado' as const, setsFavor: 3, setsContra: 1 }
    expect(corregirActaIrregular(regular, 5)).toBe(regular)
  })

  it('deja igual un 2-0 a 3 sets', () => {
    const regular = { externalId: '1', estado: 'finalizado' as const, setsFavor: 2, setsContra: 0 }
    expect(corregirActaIrregular(regular, 3)).toBe(regular)
  })
})
