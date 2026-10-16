import { describe, it, expect } from 'vitest'
import {
  errorDeSet,
  objetivoDelSet,
  puedeCambiarEstado,
  resultadoEditable,
  setsDeIncomparecencia,
  validarMarcadorFinal,
  validarMarcadorParcial,
} from '@/lib/ligas/resultadoPartidoLiga'

// Feature #831: validación pura del marcador y de los estados de un partido de liga.

const REGLAS = { setsPartido: 3, puntosSet: 25, puntosSetDecisivo: 15, diferenciaMinima: 2 }

describe('errorDeSet', () => {
  it('acepta un set ganado al objetivo con diferencia', () => {
    expect(errorDeSet(REGLAS, 0, { local: 25, visitante: 20 })).toBeNull()
    expect(errorDeSet(REGLAS, 0, { local: 20, visitante: 25 })).toBeNull()
  })

  it('exige llegar al objetivo', () => {
    expect(errorDeSet(REGLAS, 0, { local: 24, visitante: 20 })).toMatch(/25 puntos/)
  })

  it('exige la diferencia mínima y, pasado el objetivo, exactamente esa', () => {
    expect(errorDeSet(REGLAS, 0, { local: 25, visitante: 24 })).toMatch(/diferencia/)
    expect(errorDeSet(REGLAS, 0, { local: 26, visitante: 24 })).toBeNull()
    expect(errorDeSet(REGLAS, 0, { local: 27, visitante: 24 })).toMatch(/ni más ni menos/)
    expect(errorDeSet(REGLAS, 0, { local: 30, visitante: 28 })).toBeNull()
  })

  it('no admite empates ni puntos no enteros', () => {
    expect(errorDeSet(REGLAS, 0, { local: 25, visitante: 25 })).toMatch(/empate/)
    expect(errorDeSet(REGLAS, 0, { local: 25.5, visitante: 20 })).toMatch(/puntos/)
    expect(errorDeSet(REGLAS, 0, { local: -1, visitante: 25 })).toMatch(/puntos/)
  })

  it('el último set posible se juega a los puntos de desempate', () => {
    expect(objetivoDelSet(REGLAS, 2)).toBe(15)
    expect(errorDeSet(REGLAS, 2, { local: 15, visitante: 10 })).toBeNull()
    expect(errorDeSet(REGLAS, 2, { local: 14, visitante: 10 })).toMatch(/15 puntos/)
    expect(errorDeSet(REGLAS, 1, { local: 15, visitante: 10 })).toMatch(/25 puntos/)
  })
})

describe('validarMarcadorFinal', () => {
  it('acepta un 2-0 y un 2-1', () => {
    const dos = validarMarcadorFinal(REGLAS, [
      { local: 25, visitante: 20 },
      { local: 25, visitante: 22 },
    ])
    expect(dos).toEqual({ ok: true, marcador: { setsLocal: 2, setsVisitante: 0 } })
    const tres = validarMarcadorFinal(REGLAS, [
      { local: 25, visitante: 20 },
      { local: 20, visitante: 25 },
      { local: 12, visitante: 15 },
    ])
    expect(tres).toEqual({ ok: true, marcador: { setsLocal: 1, setsVisitante: 2 } })
  })

  it('rechaza un partido sin ganador', () => {
    const r = validarMarcadorFinal(REGLAS, [{ local: 25, visitante: 20 }])
    expect(r.ok).toBe(false)
    expect(validarMarcadorFinal(REGLAS, []).ok).toBe(false)
  })

  it('rechaza sets después de que el partido haya terminado', () => {
    const r = validarMarcadorFinal(REGLAS, [
      { local: 25, visitante: 20 },
      { local: 25, visitante: 20 },
      { local: 15, visitante: 10 },
    ])
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/ya había terminado/) })
  })

  it('rechaza más sets de los del partido y sets inválidos', () => {
    expect(validarMarcadorFinal(REGLAS, Array(4).fill({ local: 25, visitante: 20 })).ok).toBe(false)
    expect(validarMarcadorFinal(REGLAS, [{ local: 25, visitante: 24 }, { local: 25, visitante: 20 }]).ok).toBe(false)
    expect(validarMarcadorFinal(REGLAS, 'x').ok).toBe(false)
    expect(validarMarcadorFinal(REGLAS, [null, null]).ok).toBe(false)
  })

  it('un partido a un set se gana con ese set (de desempate)', () => {
    const r = { ...REGLAS, setsPartido: 1 }
    expect(validarMarcadorFinal(r, [{ local: 15, visitante: 9 }])).toEqual({ ok: true, marcador: { setsLocal: 1, setsVisitante: 0 } })
  })
})

describe('validarMarcadorParcial', () => {
  it('admite sets sin terminar, pero con puntos enteros y no más sets que el partido', () => {
    expect(validarMarcadorParcial(REGLAS, [{ local: 10, visitante: 8 }])).toEqual({ ok: true, sets: [{ local: 10, visitante: 8 }] })
    expect(validarMarcadorParcial(REGLAS, []).ok).toBe(true)
    expect(validarMarcadorParcial(REGLAS, Array(4).fill({ local: 1, visitante: 0 })).ok).toBe(false)
    expect(validarMarcadorParcial(REGLAS, [{ local: 1.5, visitante: 0 }]).ok).toBe(false)
    expect(validarMarcadorParcial(REGLAS, null).ok).toBe(false)
  })
})

describe('setsDeIncomparecencia', () => {
  it('da 25-0 y 25-0 al que se presentó', () => {
    expect(setsDeIncomparecencia(REGLAS, 'local')).toEqual([
      { local: 0, visitante: 25 },
      { local: 0, visitante: 25 },
    ])
    expect(setsDeIncomparecencia(REGLAS, 'visitante')).toEqual([
      { local: 25, visitante: 0 },
      { local: 25, visitante: 0 },
    ])
  })

  it('el resultado es un marcador final válido', () => {
    for (const setsPartido of [1, 3, 5]) {
      const reglas = { ...REGLAS, setsPartido }
      expect(validarMarcadorFinal(reglas, setsDeIncomparecencia(reglas, 'local')).ok).toBe(true)
    }
  })
})

describe('transiciones de estado', () => {
  it('pendiente → en curso → finalizado', () => {
    expect(puedeCambiarEstado('pendiente', 'en_curso', 'arbitro')).toBe(true)
    expect(puedeCambiarEstado('en_curso', 'finalizado', 'arbitro')).toBe(true)
    expect(puedeCambiarEstado('pendiente', 'finalizado', 'arbitro')).toBe(false)
  })

  it('un finalizado solo vuelve a en curso', () => {
    expect(puedeCambiarEstado('finalizado', 'en_curso', 'arbitro')).toBe(true)
    expect(puedeCambiarEstado('finalizado', 'pendiente', 'organizador')).toBe(false)
    expect(puedeCambiarEstado('finalizado', 'no_jugado', 'organizador')).toBe(false)
  })

  it('anular y reabrir un anulado es del organizador', () => {
    expect(puedeCambiarEstado('pendiente', 'no_jugado', 'organizador')).toBe(true)
    expect(puedeCambiarEstado('pendiente', 'no_jugado', 'arbitro')).toBe(false)
    expect(puedeCambiarEstado('no_jugado', 'pendiente', 'organizador')).toBe(true)
    expect(puedeCambiarEstado('no_jugado', 'pendiente', 'arbitro')).toBe(false)
  })

  it('el resultado solo se edita mientras no esté finalizado ni anulado', () => {
    expect(resultadoEditable('pendiente')).toBe(true)
    expect(resultadoEditable('en_curso')).toBe(true)
    expect(resultadoEditable('finalizado')).toBe(false)
    expect(resultadoEditable('no_jugado')).toBe(false)
  })
})
