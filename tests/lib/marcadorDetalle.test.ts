import { describe, it, expect } from 'vitest'
import { leerDetalleMarcador } from '@/lib/marcador/detalle'
import { esOtroResultado, setsDeCronologia } from '@/lib/marcador/cronologia'
import { conResultadoMarcador, type ResultadoMarcador } from '@/lib/marcador/resultado'

// Feature #1110: lo que se guarda de la respuesta del marcador y cómo se lee después. Reglas puras.

const T = (minuto: number) => `2026-12-12T10:${String(minuto).padStart(2, '0')}:00.000Z`

/** Se empezó a anotar en el set 2 (8-5), sin saber los puntos del primero. */
const DESDE_EL_SET_2 = {
  setsWon: { A: 2, B: 0 },
  startedAt: { set: 2, score: { A: 8, B: 5 } },
  sets: [
    { set: 1, score: null, winner: null },
    { set: 2, score: { A: 25, B: 6 }, winner: 'A' },
  ],
  timeline: [
    { type: 'set_start', set: 2, team: 'B', score: { A: 8, B: 5 }, at: T(0) },
    { type: 'point', set: 2, team: 'B', score: { A: 8, B: 6 }, at: T(1), serviceError: true },
    { type: 'timeout', set: 2, team: 'A', score: { A: 8, B: 6 }, at: T(2) },
    { type: 'correction', set: 2, score: { A: 24, B: 6 }, at: T(3) },
    { type: 'point', set: 2, team: 'A', score: { A: 25, B: 6 }, at: T(4) },
    { type: 'set_end', set: 2, score: { A: 25, B: 6 }, at: T(5) },
  ],
}

describe('leerDetalleMarcador', () => {
  it('traduce el contrato: el equipo A es el local', () => {
    const detalle = leerDetalleMarcador(DESDE_EL_SET_2)!
    expect(detalle).toMatchObject({
      setsLocal: 2,
      setsVisitante: 0,
      puntosSets: [null, { local: 25, visitante: 6 }],
      inicio: { set: 2, local: 8, visitante: 5 },
    })
    expect(detalle.cronologia[1]).toEqual({ tipo: 'punto', set: 2, equipo: 'visitante', local: 8, visitante: 6, en: T(1), falloSaque: true })
  })

  it('un campo o un evento que no se conoce no se guarda', () => {
    const detalle = leerDetalleMarcador({
      ...DESDE_EL_SET_2,
      timeline: [
        { type: 'point', set: 1, team: 'A', score: { A: 1, B: 0 }, at: T(0), dorsal: 77 },
        { type: 'substitution', set: 1, team: 'A', score: { A: 1, B: 0 }, at: T(1), out: 14, in: 88 },
      ],
    })!
    expect(detalle.cronologia).toHaveLength(1)
    expect(JSON.stringify(detalle)).not.toMatch(/77|88|dorsal/)
  })

  it.each([
    ['sin sets', { sets: undefined }],
    ['sets salteados', { sets: [{ set: 2, score: { A: 25, B: 6 } }] }],
    ['puntos negativos', { sets: [{ set: 1, score: { A: -1, B: 6 } }] }],
    ['hora no válida', { timeline: [{ type: 'point', set: 1, team: 'A', score: { A: 1, B: 0 }, at: 'ayer' }] }],
    ['cronología desmedida', { timeline: Array(5_001).fill({}) }],
    ['sets ganados que no son números', { setsWon: { A: '2', B: 0 } }],
  ])('rechaza la respuesta entera: %s', (_, cambios) => {
    expect(leerDetalleMarcador({ ...DESDE_EL_SET_2, ...cambios })).toBeNull()
  })
})

describe('setsDeCronologia', () => {
  it('empezado en el set 2: el primero sale sin puntos y el segundo dice desde dónde', () => {
    const [primero, segundo] = setsDeCronologia(leerDetalleMarcador(DESDE_EL_SET_2)!)
    expect(primero).toMatchObject({ local: null, visitante: null, puntos: [], inicioEn: null, finEn: null })
    expect(segundo).toMatchObject({
      local: 25,
      visitante: 6,
      desde: { local: 8, visitante: 5 },
      inicioEn: null,
      finEn: T(5),
      tiemposMuertos: [{ equipo: 'local', en: T(2) }],
    })
    expect(segundo.puntos.map((p) => p.tipo)).toEqual(['punto', 'correccion', 'punto'])
  })

  it('un set sin terminar enseña el último tanteo', () => {
    const [set] = setsDeCronologia({
      puntosSets: [],
      inicio: null,
      cronologia: [
        { tipo: 'inicio_set', set: 1, equipo: 'local', local: 0, visitante: 0, en: T(0) },
        { tipo: 'punto', set: 1, equipo: 'local', local: 1, visitante: 0, en: T(1) },
      ],
    })
    expect(set).toMatchObject({ local: 1, visitante: 0, inicioEn: T(0), finEn: null })
    expect(set).not.toHaveProperty('desde')
  })
})

describe('conResultadoMarcador', () => {
  const MARCADOR: ResultadoMarcador = {
    setsLocal: 2,
    setsVisitante: 1,
    puntosSets: [{ local: 25, visitante: 20 }, { local: 18, visitante: 25 }, { local: 15, visitante: 9 }],
    pendiente: false,
    conCronologia: true,
  }
  const partido = { esLocal: true, estado: 'confirmado', setsFavor: null, setsContra: null, detalleSets: null }

  it('en casa, a favor es el local; fuera, el visitante', () => {
    expect(conResultadoMarcador(partido, MARCADOR)).toMatchObject({ resultadoProvisional: true, setsFavor: 2, setsContra: 1, detalleSets: [{ favor: 25, contra: 20 }, {}, {}] })
    expect(conResultadoMarcador({ ...partido, esLocal: false }, MARCADOR)).toMatchObject({
      setsFavor: 1,
      setsContra: 2,
      detalleSets: [{ favor: 20, contra: 25 }, { favor: 25, contra: 18 }, { favor: 9, contra: 15 }],
    })
  })

  it('con resultado oficial, manda ese y la cronología sigue', () => {
    const oficial = { ...partido, estado: 'finalizado', setsFavor: 0, setsContra: 3 }
    const visto = conResultadoMarcador(oficial, MARCADOR)
    expect(visto).toMatchObject({ setsFavor: 0, setsContra: 3, conCronologia: true })
    expect(visto.resultadoProvisional).toBeUndefined()
  })

  it('sin terminar, cancelado o aplazado no hay resultado; con un set desconocido, no hay desglose', () => {
    expect(conResultadoMarcador(partido, { ...MARCADOR, setsLocal: null, setsVisitante: null }).resultadoProvisional).toBeUndefined()
    for (const estado of ['cancelado', 'aplazado']) expect(conResultadoMarcador({ ...partido, estado }, MARCADOR).setsFavor).toBeNull()
    expect(conResultadoMarcador(partido, { ...MARCADOR, puntosSets: [null, ...MARCADOR.puntosSets!.slice(1)] })).toMatchObject({ setsFavor: 2, detalleSets: null })
    expect(conResultadoMarcador(partido, undefined)).toBe(partido)
  })
})

describe('esOtroResultado', () => {
  const anotado = { local: 2, visitante: 0, puntosSets: [null, { local: 25, visitante: 6 }] }
  it('compara los sets y solo los puntos que se saben', () => {
    expect(esOtroResultado(anotado, { local: 2, visitante: 0, puntosSets: null })).toBe(false)
    expect(esOtroResultado(anotado, { local: 2, visitante: 0, puntosSets: [{ local: 25, visitante: 1 }, { local: 25, visitante: 6 }] })).toBe(false)
    expect(esOtroResultado(anotado, { local: 2, visitante: 1, puntosSets: null })).toBe(true)
    expect(esOtroResultado(anotado, { local: 2, visitante: 0, puntosSets: [{ local: 25, visitante: 1 }, { local: 25, visitante: 7 }] })).toBe(true)
  })
})
