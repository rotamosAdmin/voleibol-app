import { describe, it, expect } from 'vitest'
import {
  calcularClasificacion,
  empatesPendientes,
  sorteoValido,
  type PartidoClasificacion,
} from '@/lib/ligas/clasificacion'

// Feature #832: clasificación de una edición de liga (función pura).

type Set = [number, number]

/** Partido finalizado de `local` contra `visitante`; los sets ganados salen de los puntos. */
function partido(local: string, visitante: string, ...sets: Set[]): PartidoClasificacion {
  return {
    localId: local,
    visitanteId: visitante,
    setsLocal: sets.filter(([l, v]) => l > v).length,
    setsVisitante: sets.filter(([l, v]) => v > l).length,
    sets: sets.map(([l, v]) => ({ local: l, visitante: v })),
  }
}

const orden = (filas: { participanteId: string }[]) => filas.map((f) => f.participanteId)
const fila = (filas: ReturnType<typeof calcularClasificacion>, id: string) => filas.find((f) => f.participanteId === id)!

const GANA_20: Set[] = [
  [25, 20],
  [25, 20],
]
const PIERDE_02: Set[] = [
  [20, 25],
  [20, 25],
]

describe('puntuación', () => {
  it('2-0 da 3 al ganador y 0 al perdedor', () => {
    const c = calcularClasificacion(['A', 'B'], [partido('A', 'B', [25, 10], [25, 10])])
    expect(fila(c, 'A')).toMatchObject({ puntos: 3, ganados: 1, ganados3: 1, ganados2: 0 })
    expect(fila(c, 'B')).toMatchObject({ puntos: 0, perdidos: 1, perdidos0: 1, perdidos1: 0 })
  })

  it('2-1 da 2 al ganador y 1 al perdedor', () => {
    const c = calcularClasificacion(['A', 'B'], [partido('A', 'B', [25, 20], [20, 25], [15, 10])])
    expect(fila(c, 'A')).toMatchObject({ puntos: 2, ganados2: 1, ganados3: 0, setsFavor: 2, setsContra: 1 })
    expect(fila(c, 'B')).toMatchObject({ puntos: 1, perdidos1: 1, perdidos0: 0 })
  })

  it('gana el visitante y suma puntos de set a favor y en contra', () => {
    const c = calcularClasificacion(['A', 'B'], [partido('A', 'B', [20, 25], [18, 25])])
    expect(fila(c, 'B')).toMatchObject({ puntos: 3, puntosFavor: 50, puntosContra: 38 })
    expect(fila(c, 'A')).toMatchObject({ puntos: 0, puntosFavor: 38, puntosContra: 50 })
  })

  it('a 5 sets, 3-2 da 2/1 y 3-1 da 3/0', () => {
    const tres2 = calcularClasificacion(['A', 'B'], [partido('A', 'B', [25, 20], [20, 25], [25, 20], [20, 25], [15, 10])])
    expect([fila(tres2, 'A').puntos, fila(tres2, 'B').puntos]).toEqual([2, 1])
    const tres1 = calcularClasificacion(['A', 'B'], [partido('A', 'B', [25, 20], [20, 25], [25, 20], [25, 20])])
    expect([fila(tres1, 'A').puntos, fila(tres1, 'B').puntos]).toEqual([3, 0])
  })

  it('a un solo set, el ganador se lleva 3', () => {
    const c = calcularClasificacion(['A', 'B'], [partido('A', 'B', [25, 20])])
    expect([fila(c, 'A').puntos, fila(c, 'B').puntos]).toEqual([3, 0])
  })

  it('el 0-2 por incomparecencia (25-0, 25-0) cuenta como un 2-0', () => {
    const c = calcularClasificacion(['A', 'B'], [partido('A', 'B', [25, 0], [25, 0])])
    expect(fila(c, 'A')).toMatchObject({ puntos: 3, puntosFavor: 50, puntosContra: 0 })
    expect(fila(c, 'B')).toMatchObject({ puntos: 0, perdidos0: 1 })
  })

  it('un participante sin partidos aparece con ceros', () => {
    const c = calcularClasificacion(['A', 'B', 'C'], [partido('A', 'B', [25, 10], [25, 10])])
    // Con 0 puntos, C (balance 0) queda por delante de B (una derrota).
    expect(fila(c, 'C')).toMatchObject({ puntos: 0, jugados: 0, posicion: 2 })
  })
})

describe('orden por puntos', () => {
  it('ordena por puntos y numera las posiciones', () => {
    const c = calcularClasificacion(
      ['A', 'B', 'C'],
      [partido('A', 'B', ...GANA_20), partido('B', 'C', ...GANA_20), partido('A', 'C', ...GANA_20)]
    )
    expect(orden(c)).toEqual(['A', 'B', 'C'])
    expect(c.map((f) => f.posicion)).toEqual([1, 2, 3])
    expect(c.some((f) => f.empatePendiente)).toBe(false)
  })
})

describe('desempate, un criterio cada vez', () => {
  it('1. victorias − derrotas', () => {
    // X: gana 2-1 (2) y pierde 1-2 (1) → 3 pts, balance 0. Y: gana 2-0 → 3 pts, balance +1.
    const c = calcularClasificacion(
      ['X', 'Y', 'R', 'S'],
      [
        partido('X', 'R', [25, 20], [20, 25], [15, 10]),
        partido('S', 'X', [25, 20], [20, 25], [15, 10]),
        partido('Y', 'R', ...GANA_20),
      ]
    )
    expect(fila(c, 'X').puntos).toBe(fila(c, 'Y').puntos)
    expect(fila(c, 'Y').posicion).toBeLessThan(fila(c, 'X').posicion)
  })

  it('2. sets a favor − en contra (a 5 sets, 3-0 y 3-1 puntúan igual)', () => {
    const c = calcularClasificacion(
      ['X', 'Y', 'R', 'S'],
      [
        partido('Y', 'S', [25, 20], [25, 20], [20, 25], [25, 20]),
        partido('X', 'R', [25, 20], [25, 20], [25, 20]),
      ]
    )
    expect(fila(c, 'X').puntos).toBe(3)
    expect(fila(c, 'Y').puntos).toBe(3)
    expect(orden(c).slice(0, 2)).toEqual(['X', 'Y'])
    expect(fila(c, 'X').empatePendiente).toBe(false)
  })

  it('3. puntos a favor − en contra', () => {
    const c = calcularClasificacion(
      ['X', 'Y', 'R', 'S'],
      [partido('Y', 'R', [25, 23], [25, 23]), partido('X', 'S', [25, 10], [25, 10])]
    )
    expect(orden(c).slice(0, 2)).toEqual(['X', 'Y'])
    expect(fila(c, 'X').empatePendiente).toBe(false)
  })

  it('4. victorias de 3 puntos − victorias de 2', () => {
    // X: gana 2-0 y pierde 0-2 · Y: gana 2-1 y pierde 1-2 → 3 pts, balance 0, sets 0 y puntos 0 en los dos.
    const c = calcularClasificacion(
      ['X', 'Y', 'R', 'S', 'T', 'U'],
      [
        partido('X', 'R', ...GANA_20),
        partido('S', 'X', ...GANA_20),
        partido('Y', 'T', [25, 20], [20, 25], [15, 10]),
        partido('U', 'Y', [25, 20], [20, 25], [15, 10]),
      ]
    )
    expect(fila(c, 'X')).toMatchObject({ puntos: 3, ganados3: 1 })
    expect(fila(c, 'Y')).toMatchObject({ puntos: 3, ganados2: 1 })
    expect(fila(c, 'X').puntosFavor - fila(c, 'X').puntosContra).toBe(0)
    expect(fila(c, 'Y').puntosFavor - fila(c, 'Y').puntosContra).toBe(0)
    expect(fila(c, 'X').posicion).toBeLessThan(fila(c, 'Y').posicion)
  })
})

describe('enfrentamiento directo', () => {
  // X e Y empatan en todo; entre ellos hay un partido. R y S solo sirven de rivales.
  it('lo decide el ganador, jugara de local o de visitante', () => {
    const xGana = calcularClasificacion(
      ['X', 'Y', 'R', 'S'],
      [partido('X', 'Y', ...GANA_20), partido('Y', 'R', ...GANA_20), partido('S', 'X', ...GANA_20)]
    )
    expect(orden(xGana)).toEqual(['S', 'X', 'Y', 'R'])
    expect(fila(xGana, 'X').empatePendiente).toBe(false)

    const yGana = calcularClasificacion(
      ['X', 'Y', 'R', 'S'],
      [partido('X', 'Y', ...PIERDE_02), partido('X', 'R', ...GANA_20), partido('S', 'Y', ...GANA_20)]
    )
    expect(orden(yGana)).toEqual(['S', 'Y', 'X', 'R'])
  })

  it('con 3 empatados no se aplica: pasa al sorteo', () => {
    const c = calcularClasificacion(
      ['X', 'Y', 'Z', 'W'],
      [partido('X', 'Y', ...GANA_20), partido('Y', 'Z', ...GANA_20), partido('Z', 'X', ...GANA_20)]
    )
    expect(c.slice(0, 3).map((f) => f.posicion)).toEqual([1, 1, 1])
    expect(c.slice(0, 3).every((f) => f.empatePendiente)).toBe(true)
    expect(fila(c, 'W').posicion).toBe(4)
  })

  it('sin partido entre los dos empatados, pasa al sorteo', () => {
    const c = calcularClasificacion(['X', 'Y', 'R', 'S'], [partido('X', 'R', ...GANA_20), partido('Y', 'S', ...GANA_20)])
    expect([fila(c, 'X').posicion, fila(c, 'Y').posicion]).toEqual([1, 1])
    expect(fila(c, 'X').empatePendiente).toBe(true)
    expect([fila(c, 'R').posicion, fila(c, 'S').posicion]).toEqual([3, 3])
  })
})

describe('sorteo', () => {
  const participantes = ['X', 'Y', 'R', 'S']
  const sinDirecto = [partido('X', 'R', ...GANA_20), partido('Y', 'S', ...GANA_20)]
  const ciclo = [partido('X', 'Y', ...GANA_20), partido('Y', 'Z', ...GANA_20), partido('Z', 'X', ...GANA_20)]

  it('se aplica al mismo empate y deja de estar pendiente', () => {
    const c = calcularClasificacion(participantes, sinDirecto, [{ orden: ['Y', 'X'] }])
    expect(orden(c).slice(0, 2)).toEqual(['Y', 'X'])
    expect(c.slice(0, 2).map((f) => f.posicion)).toEqual([1, 2])
    expect(c.slice(0, 2).some((f) => f.empatePendiente)).toBe(false)
    // R y S siguen empatados sin sorteo.
    expect([fila(c, 'R').posicion, fila(c, 'R').empatePendiente]).toEqual([3, true])
  })

  it('se descarta si el empate ya no es el mismo (hay un tercero)', () => {
    const c = calcularClasificacion(['X', 'Y', 'Z', 'W'], ciclo, [{ orden: ['Y', 'X'] }])
    expect(c.slice(0, 3).every((f) => f.posicion === 1 && f.empatePendiente)).toBe(true)
  })

  it('se descarta si un criterio ya resuelve el empate', () => {
    const c = calcularClasificacion(
      ['X', 'Y', 'R'],
      [partido('X', 'R', [25, 10], [25, 10]), partido('Y', 'R', [25, 23], [25, 23])],
      [{ orden: ['Y', 'X'] }]
    )
    expect(orden(c).slice(0, 2)).toEqual(['X', 'Y'])
  })

  it('ordena un empate de 3 con su sorteo', () => {
    const c = calcularClasificacion(['X', 'Y', 'Z'], ciclo, [{ orden: ['Z', 'X', 'Y'] }])
    expect(orden(c)).toEqual(['Z', 'X', 'Y'])
    expect(c.map((f) => f.posicion)).toEqual([1, 2, 3])
  })
})

describe('sin marcador ni partidos', () => {
  it('al inicio nadie ha jugado: misma posición pero sin empate pendiente', () => {
    const c = calcularClasificacion(['A', 'B', 'C'], [])
    expect(c.map((f) => f.posicion)).toEqual([1, 1, 1])
    expect(c.some((f) => f.empatePendiente)).toBe(false)
  })

  it('ignora partidos sin ganador o con participantes ajenos a la edición', () => {
    const c = calcularClasificacion(
      ['A', 'B'],
      [partido('A', 'B'), partido('A', 'Z', [25, 10], [25, 10]), partido('Z', 'B', [25, 10], [25, 10])]
    )
    expect(c.every((f) => f.jugados === 0 && f.puntos === 0)).toBe(true)
  })
})

describe('empatesPendientes y sorteoValido', () => {
  it('agrupa los empatados pendientes por posición', () => {
    const c = calcularClasificacion(['X', 'Y', 'R', 'S'], [partido('X', 'R', ...GANA_20), partido('Y', 'S', ...GANA_20)])
    const grupos = empatesPendientes(c)
    expect(grupos.map((g) => g.map((f) => f.participanteId).sort())).toEqual([
      ['X', 'Y'],
      ['R', 'S'],
    ])
  })

  it('un sorteo exige 2 o más participantes distintos', () => {
    expect(sorteoValido(['A', 'B'])).toBe(true)
    expect(sorteoValido(['A'])).toBe(false)
    expect(sorteoValido(['A', 'A'])).toBe(false)
  })
})
