import { describe, it, expect } from 'vitest'
import {
  algunaCubrePartido,
  arbitrosDelPartido,
  cubrePartido,
  nivelDe,
  validarEntradaAsignacion,
  type AsignacionArbitro,
} from '@/lib/ligas/arbitrosLiga'

// Feature #875: a qué nivel se asigna un árbitro y qué partidos cubre cada
// asignación (lógica pura, sin base de datos).

const E1 = '11111111-1111-4111-8111-111111111111'
const E2 = '22222222-2222-4222-8222-222222222222'
const J1 = '33333333-3333-4333-8333-333333333333'
const J2 = '44444444-4444-4444-8444-444444444444'
const P1 = '55555555-5555-4555-8555-555555555555'
const P2 = '66666666-6666-4666-8666-666666666666'
const A = '77777777-7777-4777-8777-777777777777'
const B = '88888888-8888-4888-8888-888888888888'

const edicion: AsignacionArbitro = { personaId: A, edicionId: E1, jornadaId: null, partidoId: null }
const jornada: AsignacionArbitro = { personaId: A, edicionId: E1, jornadaId: J1, partidoId: null }
const partido: AsignacionArbitro = { personaId: A, edicionId: E1, jornadaId: null, partidoId: P1 }

describe('nivelDe', () => {
  it('distingue edición, jornada y partido', () => {
    expect(nivelDe(edicion)).toBe('edicion')
    expect(nivelDe(jornada)).toBe('jornada')
    expect(nivelDe(partido)).toBe('partido')
  })
})

describe('cubrePartido', () => {
  const enJ1P1 = { id: P1, edicionId: E1, jornadaId: J1 }
  const enJ1P2 = { id: P2, edicionId: E1, jornadaId: J1 }
  const enJ2P2 = { id: P2, edicionId: E1, jornadaId: J2 }
  const deOtraEdicion = { id: P1, edicionId: E2, jornadaId: J1 }

  it('la edición completa cubre cualquier partido de esa edición, también los futuros', () => {
    expect(cubrePartido(edicion, enJ1P1)).toBe(true)
    expect(cubrePartido(edicion, enJ2P2)).toBe(true)
    expect(cubrePartido(edicion, deOtraEdicion)).toBe(false)
  })

  it('una jornada cubre solo los partidos de esa jornada', () => {
    expect(cubrePartido(jornada, enJ1P1)).toBe(true)
    expect(cubrePartido(jornada, enJ1P2)).toBe(true)
    expect(cubrePartido(jornada, enJ2P2)).toBe(false)
    expect(cubrePartido(jornada, deOtraEdicion)).toBe(false)
  })

  it('un partido cubre solo ese partido', () => {
    expect(cubrePartido(partido, enJ1P1)).toBe(true)
    expect(cubrePartido(partido, enJ1P2)).toBe(false)
    expect(cubrePartido(partido, deOtraEdicion)).toBe(false)
  })

  it('algunaCubrePartido basta con una; sin asignaciones, ninguna', () => {
    expect(algunaCubrePartido([partido, jornada], enJ1P2)).toBe(true)
    expect(algunaCubrePartido([partido], enJ1P2)).toBe(false)
    expect(algunaCubrePartido([], enJ1P1)).toBe(false)
  })
})

describe('arbitrosDelPartido', () => {
  const asignaciones = [
    { personaId: A, nombre: 'Ana', jornadaId: null, partidoId: null },
    { personaId: A, nombre: 'Ana', jornadaId: J1, partidoId: null },
    { personaId: B, nombre: 'Beto', jornadaId: null, partidoId: P1 },
    { personaId: B, nombre: 'Beto', jornadaId: J2, partidoId: null },
  ]

  it('junta edición, jornada y partido sin repetir a quien lo es por varios niveles', () => {
    expect(arbitrosDelPartido(asignaciones, { id: P1, jornadaId: J1 })).toEqual([
      { personaId: A, nombre: 'Ana' },
      { personaId: B, nombre: 'Beto' },
    ])
  })

  it('en otra jornada y otro partido, solo la edición completa', () => {
    expect(arbitrosDelPartido(asignaciones, { id: P2, jornadaId: J1 })).toEqual([{ personaId: A, nombre: 'Ana' }])
  })

  it('sin asignaciones, nadie', () => {
    expect(arbitrosDelPartido([], { id: P1, jornadaId: J1 })).toEqual([])
  })
})

describe('validarEntradaAsignacion', () => {
  it('acepta una entrada válida y quita repetidos', () => {
    expect(validarEntradaAsignacion('partido', [P1, P1, P2], [A])).toEqual({ ok: true, nivel: 'partido', objetivoIds: [P1, P2], personaIds: [A] })
  })

  it('admite quitar a todos (lista de personas vacía)', () => {
    expect(validarEntradaAsignacion('edicion', [E1], [])).toEqual({ ok: true, nivel: 'edicion', objetivoIds: [E1], personaIds: [] })
  })

  it('rechaza nivel desconocido, objetivos vacíos o mal formados y personas mal formadas', () => {
    expect(validarEntradaAsignacion('liga', [E1], [A]).ok).toBe(false)
    expect(validarEntradaAsignacion('edicion', [], [A]).ok).toBe(false)
    expect(validarEntradaAsignacion('edicion', ['x'], [A]).ok).toBe(false)
    expect(validarEntradaAsignacion('edicion', 'no-es-lista', [A]).ok).toBe(false)
    expect(validarEntradaAsignacion('edicion', [E1], ['x']).ok).toBe(false)
    expect(validarEntradaAsignacion('edicion', [E1], null).ok).toBe(false)
  })
})
