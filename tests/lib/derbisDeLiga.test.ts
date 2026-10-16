import { describe, it, expect } from 'vitest'
import { sinDerbisRepetidos } from '@/lib/competiciones/derbisDeLiga'

// Feature #833: un derbi de liga (dos equipos del club) se ve una sola vez en las vistas generales.
describe('sinDerbisRepetidos', () => {
  it('deja una sola fila por partido de liga, la de menor id, y no toca el resto', () => {
    const filas = [
      { id: 'b', derbi_clave: 'liga:1' },
      { id: 'a', derbi_clave: 'liga:1' },
      { id: 'c', derbi_clave: 'liga:2' },
      { id: 'd', derbi_clave: null },
      { id: 'e', derbi_clave: null },
    ]

    expect(sinDerbisRepetidos(filas).map((f) => f.id)).toEqual(['a', 'c', 'd', 'e'])
  })

  it('si solo hay una de las dos filas (ámbito de un entrenador), la conserva', () => {
    expect(sinDerbisRepetidos([{ id: 'z', derbi_clave: 'liga:1' }])).toHaveLength(1)
  })
})
