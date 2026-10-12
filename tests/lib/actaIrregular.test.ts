import { describe, it, expect } from 'vitest'
import { corregirActaIrregular, esActaIrregular } from '@/lib/competiciones/actaIrregular'

// Feature #769: partido "finalizado" en el que ningún equipo ha ganado 3 sets.
describe('esActaIrregular', () => {
  it('finalizado 0-0 es irregular', () => {
    expect(esActaIrregular({ externalId: '1', estado: 'finalizado', setsFavor: 0, setsContra: 0 })).toBe(true)
  })

  it('finalizado 2-1 es irregular', () => {
    expect(esActaIrregular({ externalId: '1', estado: 'finalizado', setsFavor: 2, setsContra: 1 })).toBe(true)
  })

  it('finalizado con un equipo a 3 sets es regular', () => {
    expect(esActaIrregular({ externalId: '1', estado: 'finalizado', setsFavor: 3, setsContra: 0 })).toBe(false)
    expect(esActaIrregular({ externalId: '1', estado: 'finalizado', setsFavor: 2, setsContra: 3 })).toBe(false)
  })

  it('sin marcador del proveedor (CSV, manual) no se juzga', () => {
    expect(esActaIrregular({ externalId: '1', estado: 'finalizado' })).toBe(false)
    expect(esActaIrregular({ externalId: '1', estado: 'finalizado', setsFavor: null, setsContra: null })).toBe(false)
  })

  it('un partido no finalizado nunca es irregular', () => {
    expect(esActaIrregular({ externalId: '1', estado: 'confirmado', setsFavor: 0, setsContra: 0 })).toBe(false)
  })
})

describe('corregirActaIrregular', () => {
  it('pasa el acta irregular a confirmado y sin marcador', () => {
    expect(
      corregirActaIrregular({ externalId: '1', estado: 'finalizado', setsFavor: 0, setsContra: 0, detalleSets: [] })
    ).toEqual({ externalId: '1', estado: 'confirmado' })
  })

  it('deja igual un resultado regular', () => {
    const regular = { externalId: '1', estado: 'finalizado' as const, setsFavor: 3, setsContra: 1 }
    expect(corregirActaIrregular(regular)).toBe(regular)
  })
})
