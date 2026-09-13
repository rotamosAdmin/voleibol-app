import { describe, it, expect } from 'vitest'
import { partirNombreClub } from '@/lib/partirNombreClub'

// Heurística de Fase 0 (issue #241, ver docs/TODO.md): las 2 primeras
// palabras son el genérico institucional, el resto el nombre propio.

describe('partirNombreClub', () => {
  it('divide un nombre de 4 palabras en genérico (2 primeras) + propio (resto)', () => {
    expect(partirNombreClub('Club Voleibol Collado Villalba')).toEqual({
      generico: 'Club Voleibol',
      propio: 'Collado Villalba',
    })
  })

  it('con más de 2 palabras en el nombre propio, las agrupa todas', () => {
    expect(partirNombreClub('Club Voleibol Torrelodones Norte')).toEqual({
      generico: 'Club Voleibol',
      propio: 'Torrelodones Norte',
    })
  })

  it('con 2 palabras o menos, no hay línea genérica: todo va al nombre propio', () => {
    expect(partirNombreClub('Voleibol Majadahonda')).toEqual({ generico: '', propio: 'Voleibol Majadahonda' })
    expect(partirNombreClub('ClubX')).toEqual({ generico: '', propio: 'ClubX' })
  })

  it('ignora espacios repetidos o de más', () => {
    expect(partirNombreClub('  Club   Voleibol   Collado Villalba  ')).toEqual({
      generico: 'Club Voleibol',
      propio: 'Collado Villalba',
    })
  })
})
