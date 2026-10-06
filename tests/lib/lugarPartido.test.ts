import { describe, expect, it } from 'vitest'
import { enlaceMapsPartido, textoLugarPartido } from '@/lib/partidos/lugarPartido'

describe('textoLugarPartido (feature #634)', () => {
  it('local con cancha: "Local · pabellón · cancha"', () => {
    expect(
      textoLugarPartido({ esLocal: true, pabellonNombre: 'Kike Blanco', canchaNombre: 'Cancha 1', lugar: null })
    ).toBe('Local · Kike Blanco · Cancha 1')
  })

  it('local sincronizado sin cancha: "Local · " + lugar del proveedor', () => {
    expect(
      textoLugarPartido({ esLocal: true, pabellonNombre: null, canchaNombre: null, lugar: 'PABELLON KIKE BLANCO, C/ RIO 2' })
    ).toBe('Local · PABELLON KIKE BLANCO, C/ RIO 2')
  })

  it('local sin cancha ni lugar: "Local", nunca vacío', () => {
    expect(textoLugarPartido({ esLocal: true, pabellonNombre: null, canchaNombre: null, lugar: '  ' })).toBe('Local')
  })

  it('visitante: el lugar tal cual, sin prefijo; null si no hay', () => {
    expect(textoLugarPartido({ esLocal: false, lugar: 'Pabellón rival' })).toBe('Pabellón rival')
    expect(textoLugarPartido({ esLocal: false, lugar: null })).toBeNull()
  })
})

describe('enlaceMapsPartido (feature #634)', () => {
  it('local con pabellón propio: usa la dirección del pabellón', () => {
    expect(
      enlaceMapsPartido({ esLocal: true, pabellonNombre: 'Kike Blanco', pabellonDireccion: 'Calle Real 1', lugar: null })
    ).toContain(encodeURIComponent('Calle Real 1'))
  })

  it('local sincronizado sin pabellón propio: usa el lugar del proveedor', () => {
    expect(enlaceMapsPartido({ esLocal: true, pabellonNombre: null, lugar: 'PABELLON KIKE BLANCO' })).toContain(
      encodeURIComponent('PABELLON KIKE BLANCO')
    )
  })

  it('visitante: dirección o, en su defecto, lugar; null si no hay nada', () => {
    expect(enlaceMapsPartido({ esLocal: false, direccion: 'Av. Rival 3', lugar: 'Pab. rival' })).toContain(
      encodeURIComponent('Av. Rival 3')
    )
    expect(enlaceMapsPartido({ esLocal: false, direccion: null, lugar: null })).toBeNull()
  })
})
