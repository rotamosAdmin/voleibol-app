import { describe, it, expect } from 'vitest'
import { horaDeFranja, validarDatosJornada, validarPartidosJornada, type PartidoJornada } from '@/lib/ligas/jornadasLiga'

// Feature #830: validación pura de una jornada de liga.

const contexto = {
  equipoIds: ['a', 'b', 'c', 'd'],
  yaCruzados: [['a', 'b']] as [string, string][],
  datos: { horaInicio: '10:00', duracionMin: 60 },
}
const p = (localId: string, visitanteId: string, franja: number, cancha: 1 | 2): PartidoJornada => ({ localId, visitanteId, franja, cancha })

describe('validarDatosJornada', () => {
  const base = { fecha: '2026-11-07', horaInicio: '10:00', duracionMin: 60, partidosPorEquipo: 2 }
  it('acepta datos correctos', () => {
    expect(validarDatosJornada(base)).toEqual({ ok: true, datos: base })
  })
  it('rechaza fecha, hora, duración y partidos por equipo no válidos', () => {
    expect(validarDatosJornada({ ...base, fecha: '2026-02-30' }).ok).toBe(false)
    expect(validarDatosJornada({ ...base, horaInicio: '25:00' }).ok).toBe(false)
    expect(validarDatosJornada({ ...base, duracionMin: 5 }).ok).toBe(false)
    expect(validarDatosJornada({ ...base, partidosPorEquipo: 0 }).ok).toBe(false)
    expect(validarDatosJornada({ ...base, partidosPorEquipo: 1.5 }).ok).toBe(false)
  })
})

describe('horaDeFranja', () => {
  it('suma la duración por franja y no pasa de medianoche', () => {
    expect(horaDeFranja('10:00', 60, 0)).toBe('10:00')
    expect(horaDeFranja('10:30', 45, 2)).toBe('12:00')
    expect(horaDeFranja('23:00', 60, 1)).toBeNull()
  })
})

describe('validarPartidosJornada', () => {
  it('acepta una jornada correcta', () => {
    expect(validarPartidosJornada([p('a', 'c', 0, 1), p('b', 'd', 0, 2), p('a', 'd', 1, 1)], contexto)).toEqual({ ok: true })
  })
  it('rechaza un cruce ya jugado en otra jornada', () => {
    const r = validarPartidosJornada([p('b', 'a', 0, 1)], contexto)
    expect(r.ok).toBe(false)
  })
  it('rechaza un cruce repetido dentro de la jornada', () => {
    const r = validarPartidosJornada([p('a', 'c', 0, 1), p('c', 'a', 1, 1)], contexto)
    expect(r).toEqual({ ok: false, errores: [expect.stringContaining('repetido')] })
  })
  it('rechaza un equipo en las dos canchas a la vez', () => {
    const r = validarPartidosJornada([p('a', 'c', 0, 1), p('a', 'd', 0, 2)], contexto)
    expect(r).toEqual({ ok: false, errores: [expect.stringContaining('dos canchas a la vez')] })
  })
  it('rechaza dos partidos en la misma cancha y hora', () => {
    const r = validarPartidosJornada([p('a', 'c', 0, 1), p('b', 'd', 0, 1)], contexto)
    expect(r.ok).toBe(false)
  })
  it('rechaza equipos ajenos a la jornada, contra sí mismo y fuera del día', () => {
    expect(validarPartidosJornada([p('a', 'z', 0, 1)], contexto).ok).toBe(false)
    expect(validarPartidosJornada([p('a', 'a', 0, 1)], contexto).ok).toBe(false)
    expect(validarPartidosJornada([p('a', 'c', 20, 1)], contexto).ok).toBe(false)
  })
})
