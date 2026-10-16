import { describe, it, expect } from 'vitest'
import { claveCruce, generarJornada, type EquipoJornada } from '@/lib/ligas/generadorJornada'

// Feature #830: generador puro de enfrentamientos de una jornada de liga.

function equipos(n: number, clubes = n): EquipoJornada[] {
  return Array.from({ length: n }, (_, i) => ({ id: `e${i}`, clubId: `c${i % clubes}` }))
}

function entrada(n: number, extra: Partial<Parameters<typeof generarJornada>[0]> = {}) {
  return { equipos: equipos(n), partidosPorEquipo: 2, yaCruzados: [] as [string, string][], semilla: 1, ...extra }
}

describe('generarJornada', () => {
  it('es determinista dada una semilla y cambia con otra', () => {
    const a = generarJornada(entrada(6, { semilla: 7 }))
    const b = generarJornada(entrada(6, { semilla: 7 }))
    expect(a).toEqual(b)
    const distintas = [1, 2, 3, 4, 5].map((s) => JSON.stringify(generarJornada(entrada(6, { semilla: s })).partidos))
    expect(new Set(distintas).size).toBeGreaterThan(1)
  })

  it('da a cada equipo los partidos pedidos y no repite cruces', () => {
    const { partidos, faltan } = generarJornada(entrada(6))
    expect(faltan).toEqual([])
    const claves = partidos.map((p) => claveCruce(p.localId, p.visitanteId))
    expect(new Set(claves).size).toBe(claves.length)
    for (const e of equipos(6)) {
      const jugados = partidos.filter((p) => p.localId === e.id || p.visitanteId === e.id).length
      expect(jugados).toBe(2)
    }
  })

  it('nunca repite un cruce de una jornada anterior', () => {
    const yaCruzados: [string, string][] = [['e0', 'e1'], ['e2', 'e3'], ['e4', 'e5']]
    for (let semilla = 1; semilla <= 10; semilla++) {
      const { partidos } = generarJornada(entrada(6, { yaCruzados, semilla }))
      const previos = new Set(yaCruzados.map(([a, b]) => claveCruce(a, b)))
      for (const p of partidos) expect(previos.has(claveCruce(p.localId, p.visitanteId))).toBe(false)
    }
  })

  it('prefiere cruces entre clubes distintos', () => {
    // 4 equipos de 2 clubes: hay cruces suficientes entre clubes para todos.
    const lista = [
      { id: 'a1', clubId: 'A' },
      { id: 'a2', clubId: 'A' },
      { id: 'b1', clubId: 'B' },
      { id: 'b2', clubId: 'B' },
    ]
    for (let semilla = 1; semilla <= 10; semilla++) {
      const { partidos } = generarJornada({ equipos: lista, partidosPorEquipo: 2, yaCruzados: [], semilla })
      for (const p of partidos) expect(p.localId[0]).not.toBe(p.visitanteId[0])
    }
  })

  it('usa dos canchas y nunca pone a un equipo dos veces en la misma franja', () => {
    for (let semilla = 1; semilla <= 20; semilla++) {
      const { partidos } = generarJornada(entrada(8, { semilla }))
      expect(partidos.every((p) => p.cancha === 1 || p.cancha === 2)).toBe(true)
      const porFranja = new Map<number, string[]>()
      for (const p of partidos) porFranja.set(p.franja, [...(porFranja.get(p.franja) ?? []), p.localId, p.visitanteId])
      for (const ids of porFranja.values()) expect(new Set(ids).size).toBe(ids.length)
      const canchas = partidos.map((p) => `${p.franja}-${p.cancha}`)
      expect(new Set(canchas).size).toBe(canchas.length)
    }
  })

  it('con una sola cancha usa solo la 1, una franja por partido', () => {
    const { partidos, faltan } = generarJornada(entrada(4, { canchas: 1 }))
    expect(faltan).toEqual([])
    expect(partidos.every((p) => p.cancha === 1)).toBe(true)
    expect(partidos.map((p) => p.franja)).toEqual(partidos.map((_, i) => i))
  })

  it('minimiza la espera: con 4 equipos y 2 partidos cada uno nadie espera entre partidos', () => {
    const { partidos } = generarJornada(entrada(4))
    for (const e of equipos(4)) {
      const franjas = partidos.filter((p) => p.localId === e.id || p.visitanteId === e.id).map((p) => p.franja)
      expect(Math.max(...franjas) - Math.min(...franjas) + 1).toBe(franjas.length)
    }
  })

  it('con un número impar de equipos propone lo posible e indica a quién le falta', () => {
    const { partidos, faltan } = generarJornada(entrada(5, { partidosPorEquipo: 1 }))
    expect(partidos).toHaveLength(2)
    expect(faltan).toHaveLength(1)
    expect(faltan[0].faltan).toBe(1)
  })

  it('sin solución completa (cruces agotados) devuelve lo mejor posible y a quién falta', () => {
    // 3 equipos, ya se cruzaron entre sí todos menos e0-e1: solo cabe un partido.
    const { partidos, faltan } = generarJornada({
      equipos: equipos(3),
      partidosPorEquipo: 2,
      yaCruzados: [['e0', 'e2'], ['e1', 'e2']],
      semilla: 3,
    })
    expect(partidos).toHaveLength(1)
    expect(new Set(faltan.map((f) => f.equipoId))).toEqual(new Set(['e0', 'e1', 'e2']))
    expect(faltan.find((f) => f.equipoId === 'e2')?.faltan).toBe(2)
  })

  it('con menos de dos equipos no propone nada', () => {
    expect(generarJornada(entrada(1)).partidos).toEqual([])
    expect(generarJornada(entrada(0))).toEqual({ partidos: [], faltan: [] })
  })
})
