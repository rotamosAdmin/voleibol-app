import { describe, it, expect } from 'vitest'
import { validarResultadoManual } from '@/lib/partidos/resultadoManual'

// Feature #799: resultado puesto a mano desde «Gestionar partido».
describe('validarResultadoManual', () => {
  const sin = (setsFavor: number, setsContra: number) => ({ setsFavor, setsContra, parciales: [] })

  it('a 5 sets: el ganador llega a 3', () => {
    expect(validarResultadoManual(sin(3, 1), 5)).toBeNull()
    expect(validarResultadoManual(sin(2, 3), 5)).toBeNull()
    expect(validarResultadoManual(sin(2, 1), 5)).toBe('En esta competición gana quien llega a 3 sets.')
  })

  it('a 3 sets: el ganador llega a 2', () => {
    expect(validarResultadoManual(sin(2, 1), 3)).toBeNull()
    expect(validarResultadoManual(sin(3, 0), 3)).toBe('En esta competición gana quien llega a 2 sets.')
  })

  it('sin número fijo de sets, basta con que haya ganador', () => {
    expect(validarResultadoManual(sin(1, 0), null)).toBeNull()
    expect(validarResultadoManual(sin(1, 1), null)).toBe('Un partido de voleibol no puede terminar en empate.')
  })

  it('sets obligatorios y enteros', () => {
    expect(validarResultadoManual(sin(NaN, 1), 5)).toBe('Indica los sets de cada equipo.')
    expect(validarResultadoManual(sin(-1, 3), 5)).toBe('Indica los sets de cada equipo.')
  })

  it('parciales: uno por set jugado y coherentes con el resultado', () => {
    const parciales = [
      { favor: 25, contra: 20 },
      { favor: 22, contra: 25 },
      { favor: 25, contra: 18 },
      { favor: 25, contra: 23 },
    ]
    expect(validarResultadoManual({ setsFavor: 3, setsContra: 1, parciales }, 5)).toBeNull()
    expect(validarResultadoManual({ setsFavor: 3, setsContra: 1, parciales: parciales.slice(0, 3) }, 5)).toBe(
      'Indica los puntos de todos los sets jugados, o de ninguno.'
    )
    expect(validarResultadoManual({ setsFavor: 1, setsContra: 3, parciales }, 5)).toBe('Los puntos de los sets no coinciden con el resultado.')
  })

  it('parciales: sin empates y el último set lo gana el ganador', () => {
    expect(
      validarResultadoManual({ setsFavor: 2, setsContra: 1, parciales: [{ favor: 25, contra: 25 }, { favor: 25, contra: 20 }, { favor: 15, contra: 10 }] }, 3)
    ).toBe('El set 1 no puede terminar en empate.')
    expect(
      validarResultadoManual({ setsFavor: 2, setsContra: 1, parciales: [{ favor: 25, contra: 20 }, { favor: 25, contra: 20 }, { favor: 10, contra: 15 }] }, 3)
    ).toBe('El último set tiene que ganarlo el ganador del partido.')
  })
})
