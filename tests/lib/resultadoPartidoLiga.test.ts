import { describe, it, expect } from 'vitest'
import {
  avisoCambioPuntos,
  errorDeReglasDelSet,
  errorTiempoMuerto,
  errorDeSet,
  objetivoDelSet,
  partidoDecidido,
  puedeCambiarEstado,
  resultadoEditable,
  setsDeIncomparecencia,
  setsTerminados,
  tiemposMuertosDe,
  validarFinalizarSet,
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

  it('un finalizado solo vuelve a en curso, y solo con el administrador (feature #1019)', () => {
    expect(puedeCambiarEstado('finalizado', 'en_curso', 'administrador')).toBe(true)
    expect(puedeCambiarEstado('finalizado', 'en_curso', 'arbitro')).toBe(false)
    expect(puedeCambiarEstado('finalizado', 'en_curso', 'organizador')).toBe(false)
    expect(puedeCambiarEstado('finalizado', 'pendiente', 'administrador')).toBe(false)
    expect(puedeCambiarEstado('finalizado', 'no_jugado', 'administrador')).toBe(false)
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

// Feature #876: «Finalizar set» y partido decidido.
describe('validarFinalizarSet', () => {
  it('acepta un set terminado y avisa de que todavía no hay ganador', () => {
    expect(validarFinalizarSet(REGLAS, [{ local: 25, visitante: 20 }])).toEqual({ ok: true, decidido: false })
  })

  it('con el segundo set ganado por el mismo equipo, el partido está decidido', () => {
    expect(
      validarFinalizarSet(REGLAS, [
        { local: 25, visitante: 20 },
        { local: 25, visitante: 22 },
      ])
    ).toEqual({ ok: true, decidido: true })
  })

  it('con un set para cada uno, el desempate se juega a 15', () => {
    const dos = [
      { local: 25, visitante: 20 },
      { local: 18, visitante: 25 },
    ]
    expect(validarFinalizarSet(REGLAS, dos)).toEqual({ ok: true, decidido: false })
    expect(validarFinalizarSet(REGLAS, [...dos, { local: 15, visitante: 13 }])).toEqual({ ok: true, decidido: true })
    expect(validarFinalizarSet(REGLAS, [...dos, { local: 14, visitante: 12 }])).toMatchObject({ ok: false })
  })

  it('rechaza un set sin terminar, sin diferencia o vacío', () => {
    expect(validarFinalizarSet(REGLAS, [{ local: 10, visitante: 8 }])).toMatchObject({ ok: false, error: expect.stringMatching(/25 puntos/) })
    expect(validarFinalizarSet(REGLAS, [{ local: 25, visitante: 24 }])).toMatchObject({ ok: false, error: expect.stringMatching(/diferencia/) })
    expect(validarFinalizarSet(REGLAS, [])).toMatchObject({ ok: false })
    expect(validarFinalizarSet(REGLAS, 'no son sets')).toMatchObject({ ok: false })
  })

  it('rechaza un set anotado cuando el partido ya estaba decidido', () => {
    expect(
      validarFinalizarSet(REGLAS, [
        { local: 25, visitante: 20 },
        { local: 25, visitante: 22 },
        { local: 25, visitante: 10 },
      ])
    ).toMatchObject({ ok: false, error: expect.stringMatching(/ya había terminado/) })
  })
})

describe('partidoDecidido', () => {
  it('cuenta solo los sets terminados: un set en juego no decide', () => {
    expect(partidoDecidido(REGLAS, [{ local: 25, visitante: 20 }, { local: 20, visitante: 15 }])).toBe(false)
    expect(partidoDecidido(REGLAS, [{ local: 25, visitante: 20 }, { local: 25, visitante: 15 }])).toBe(true)
    expect(partidoDecidido(REGLAS, [])).toBe(false)
  })

  it('respeta el número de sets de la edición', () => {
    const cinco = { ...REGLAS, setsPartido: 5 }
    const dos = [
      { local: 25, visitante: 20 },
      { local: 25, visitante: 22 },
    ]
    expect(partidoDecidido(cinco, dos)).toBe(false)
    expect(partidoDecidido(cinco, [...dos, { local: 25, visitante: 10 }])).toBe(true)
  })
})

describe('reglas del torneo en cada set', () => {
  const cinco = { ...REGLAS, setsPartido: 5 }

  it('a 3 sets los dos primeros van a 25 con diferencia de 2 y el último a 15', () => {
    expect([0, 1, 2].map((i) => objetivoDelSet(REGLAS, i))).toEqual([25, 25, 15])
    expect(errorDeSet(REGLAS, 2, { local: 15, visitante: 13 })).toBeNull()
    expect(errorDeSet(REGLAS, 2, { local: 15, visitante: 14 })).toMatch(/diferencia/)
    expect(errorDeSet(REGLAS, 1, { local: 15, visitante: 10 })).toMatch(/25 puntos/)
  })

  it('a 5 sets los cuatro primeros van a 25 y solo el quinto a 15', () => {
    expect([0, 1, 2, 3, 4].map((i) => objetivoDelSet(cinco, i))).toEqual([25, 25, 25, 25, 15])
    expect(errorDeSet(cinco, 2, { local: 15, visitante: 10 })).toMatch(/25 puntos/)
    expect(errorDeSet(cinco, 4, { local: 15, visitante: 10 })).toBeNull()
  })

  it('25-24 no gana: hace falta 26-24 o 27-25', () => {
    expect(errorDeSet(REGLAS, 0, { local: 25, visitante: 24 })).not.toBeNull()
    expect(errorDeSet(REGLAS, 0, { local: 26, visitante: 24 })).toBeNull()
    expect(errorDeSet(REGLAS, 0, { local: 27, visitante: 25 })).toBeNull()
    expect(errorDeReglasDelSet(REGLAS, 0, { local: 27, visitante: 24 })).toMatch(/ni más ni menos/)
  })
})

describe('avisoCambioPuntos', () => {
  const cambio = (antes: [number, number], despues: [number, number], origen: 'paso' | 'manual', indice = 0) =>
    avisoCambioPuntos(REGLAS, indice, { local: antes[0], visitante: antes[1] }, { local: despues[0], visitante: despues[1] }, origen)

  it('no avisa mientras se juega: 24-24, 25-24, 26-24 o 25-20', () => {
    expect(cambio([24, 23], [24, 24], 'paso')).toBeNull()
    expect(cambio([24, 24], [25, 24], 'paso')).toBeNull()
    expect(cambio([25, 24], [26, 24], 'paso')).toBeNull()
    expect(cambio([24, 20], [25, 20], 'paso')).toBeNull()
    expect(cambio([0, 0], [1, 0], 'paso')).toBeNull()
  })

  it('avisa de un marcador que no se puede dar jugando: 27-20, 30-24', () => {
    expect(cambio([26, 20], [27, 20], 'paso')).toMatch(/27-20 no se puede dar jugando/)
    expect(cambio([0, 0], [27, 20], 'manual')).toMatch(/Set 1/)
    expect(cambio([29, 24], [30, 24], 'paso')).not.toBeNull()
  })

  it('avisa de sumar con el + a un set ya terminado, pero no de restar ni de corregir un valor escrito', () => {
    expect(cambio([25, 20], [25, 21], 'paso')).toMatch(/ya estaba terminado con 25-20/)
    expect(cambio([25, 20], [26, 20], 'paso')).not.toBeNull()
    expect(cambio([25, 20], [24, 20], 'paso')).toBeNull()
    expect(cambio([25, 20], [25, 22], 'manual')).toBeNull()
  })

  it('en el set decisivo el objetivo es 15', () => {
    expect(cambio([15, 10], [15, 11], 'paso', 2)).toMatch(/Set 3/)
    expect(cambio([14, 10], [15, 10], 'paso', 2)).toBeNull()
    expect(cambio([16, 14], [17, 14], 'paso', 2)).not.toBeNull()
  })
})

describe('con el aviso de puntos irregulares aceptado', () => {
  const irregular = [{ local: 22, visitante: 20 }, { local: 25, visitante: 10 }]

  it('un set que incumple las reglas solo se admite aceptando; un empate, nunca', () => {
    expect(validarMarcadorFinal(REGLAS, irregular).ok).toBe(false)
    expect(validarMarcadorFinal(REGLAS, irregular, true)).toEqual({ ok: true, marcador: { setsLocal: 2, setsVisitante: 0 } })
    expect(validarMarcadorFinal(REGLAS, [{ local: 20, visitante: 20 }, { local: 25, visitante: 10 }], true).ok).toBe(false)
    expect(validarFinalizarSet(REGLAS, [{ local: 22, visitante: 20 }]).ok).toBe(false)
    expect(validarFinalizarSet(REGLAS, [{ local: 22, visitante: 20 }], true)).toEqual({ ok: true, decidido: false })
    expect(validarFinalizarSet(REGLAS, [{ local: 20, visitante: 20 }], true).ok).toBe(false)
  })

  it('el último set cuenta para el partido solo cuando está terminado', () => {
    expect(setsTerminados(REGLAS, [{ local: 25, visitante: 20 }, { local: 10, visitante: 8 }])).toEqual([{ local: 25, visitante: 20 }])
    expect(setsTerminados(REGLAS, [{ local: 22, visitante: 20 }, { local: 10, visitante: 8 }])).toHaveLength(1)
  })
})

describe('tiempos muertos (feature #1019)', () => {
  const lista = [
    { set: 1, equipo: 'local' as const },
    { set: 1, equipo: 'visitante' as const },
    { set: 1, equipo: 'local' as const },
    { set: 2, equipo: 'local' as const },
  ]

  it('cuenta los de un equipo en un set', () => {
    expect(tiemposMuertosDe(lista, 1, 'local')).toBe(2)
    expect(tiemposMuertosDe(lista, 1, 'visitante')).toBe(1)
    expect(tiemposMuertosDe(lista, 3, 'local')).toBe(0)
  })

  it('no deja pasar del máximo de la edición', () => {
    expect(errorTiempoMuerto(2, 1)).toBeNull()
    expect(errorTiempoMuerto(2, 2)).toBe('Cada equipo puede pedir como mucho 2 tiempos muertos por set.')
    expect(errorTiempoMuerto(1, 1)).toBe('Cada equipo puede pedir como mucho 1 tiempo muerto por set.')
    expect(errorTiempoMuerto(0, 0)).toBe('Esta liga no admite tiempos muertos.')
  })
})
