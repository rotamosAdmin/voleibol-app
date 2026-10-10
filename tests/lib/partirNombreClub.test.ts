import { describe, it, expect } from 'vitest'
import { avisoNombreCortoNoEncaja, partirNombreClub } from '@/lib/partirNombreClub'

// Feature #672: la línea grande es el nombre corto de Ajustes › Identidad y
// la pequeña lo que lo precede en el nombre oficial (antes, heurística de
// las 2 primeras palabras, issue #241).

describe('partirNombreClub', () => {
  it('separa lo que precede al nombre corto en el nombre oficial', () => {
    expect(partirNombreClub('Club Voleibol Collado Villalba', 'Collado Villalba')).toEqual({
      generico: 'Club Voleibol',
      propio: 'Collado Villalba',
    })
  })

  it('funciona con nombres que la heurística anterior partía mal', () => {
    expect(partirNombreClub('Club Deportivo Elemental de Voleibol Torrelodones', 'Torrelodones')).toEqual({
      generico: 'Club Deportivo Elemental de Voleibol',
      propio: 'Torrelodones',
    })
  })

  it('sin línea genérica si el nombre oficial no termina en el nombre corto', () => {
    expect(partirNombreClub('Club Voleibol Collado Villalba', 'CV Villalba')).toEqual({ generico: '', propio: 'CV Villalba' })
    expect(partirNombreClub('Majadahonda', 'Majadahonda')).toEqual({ generico: '', propio: 'Majadahonda' })
  })

  it('no confunde un final de palabra con el nombre corto', () => {
    expect(partirNombreClub('Club Voleibol Navalcarnero', 'carnero')).toEqual({ generico: '', propio: 'carnero' })
  })

  it('ignora mayúsculas y espacios sobrantes al comparar', () => {
    expect(partirNombreClub('  Club   Voleibol   Collado Villalba  ', 'collado villalba')).toEqual({
      generico: 'Club Voleibol',
      propio: 'collado villalba',
    })
  })

  it('con el nombre corto vacío, usa el nombre oficial completo', () => {
    expect(partirNombreClub('Club Voleibol Collado Villalba', '  ')).toEqual({
      generico: '',
      propio: 'Club Voleibol Collado Villalba',
    })
  })
})

// Issue #725: aviso cuando el nombre oficial no termina en el nombre corto.
describe('avisoNombreCortoNoEncaja', () => {
  it('avisa si el nombre oficial ya no termina en el nombre corto', () => {
    expect(avisoNombreCortoNoEncaja('Dragons Voleibol Moralzarzal', 'Collado Villalba')).toBe(
      'La cabecera mostrará solo «Collado Villalba», sin la línea pequeña, porque el nombre oficial no termina en el nombre corto. Si no es lo que quieres, cambia el nombre corto por el final del nombre oficial.'
    )
  })

  it.each([
    ['encajan', 'Club Voleibol Collado Villalba', 'Collado Villalba'],
    ['encajan sin distinguir mayúsculas ni espacios', 'Dragons  Voleibol MORALZARZAL', ' moralzarzal '],
    ['son el mismo', 'Moralzarzal', 'moralzarzal'],
    ['falta el nombre corto', 'Club Voleibol Moralzarzal', ''],
    ['falta el nombre oficial', null, 'Moralzarzal'],
  ])('no avisa si %s', (_, nombre, nombreCorto) => {
    expect(avisoNombreCortoNoEncaja(nombre, nombreCorto)).toBeNull()
  })
})
