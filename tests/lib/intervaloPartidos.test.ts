import { describe, it, expect } from 'vitest'
import { resolverIntervaloPartidos, textoIntervaloPartidos } from '@/lib/partidos/intervaloPartidos'

const HOY = '2026-10-07' // miércoles

describe('resolverIntervaloPartidos (feature #632)', () => {
  it('por defecto, el mes de hoy (feature #758)', () => {
    expect(resolverIntervaloPartidos(undefined, undefined, HOY)).toEqual(resolverIntervaloPartidos('mes', undefined, HOY))
  })

  it('semana: la de hoy de lunes a domingo', () => {
    expect(resolverIntervaloPartidos('semana', undefined, HOY)).toEqual({
      intervalo: 'semana',
      inicio: '2026-10-05',
      fin: '2026-10-11',
      inicioAnterior: '2026-09-28',
      inicioSiguiente: '2026-10-12',
    })
  })

  it('normaliza cualquier inicio al lunes de su semana', () => {
    expect(resolverIntervaloPartidos('semana', '2026-11-01', HOY)).toMatchObject({ inicio: '2026-10-26', fin: '2026-11-01' })
  })

  it('mes: del día 1 al último día del mes', () => {
    expect(resolverIntervaloPartidos('mes', undefined, HOY)).toEqual({
      intervalo: 'mes',
      inicio: '2026-10-01',
      fin: '2026-10-31',
      inicioAnterior: '2026-09-01',
      inicioSiguiente: '2026-11-01',
    })
  })

  it('mes: cruza el cambio de año y respeta febrero', () => {
    expect(resolverIntervaloPartidos('mes', '2026-12-15', HOY)).toMatchObject({ inicio: '2026-12-01', fin: '2026-12-31', inicioSiguiente: '2027-01-01' })
    expect(resolverIntervaloPartidos('mes', '2027-01-20', HOY)).toMatchObject({ inicioAnterior: '2026-12-01' })
    expect(resolverIntervaloPartidos('mes', '2028-02-10', HOY)).toMatchObject({ fin: '2028-02-29' })
  })

  it('temporada no tiene fechas', () => {
    expect(resolverIntervaloPartidos('temporada', '2026-10-01', HOY)).toEqual({ intervalo: 'temporada' })
  })

  it('un intervalo o un inicio no válidos caen al mes de hoy', () => {
    expect(resolverIntervaloPartidos('anio', 'no-es-fecha', HOY)).toMatchObject({ intervalo: 'mes', inicio: '2026-10-01' })
  })
})

describe('textoIntervaloPartidos', () => {
  it('semana: rango de días; mes: nombre del mes', () => {
    const semana = resolverIntervaloPartidos('semana', undefined, HOY)
    const mes = resolverIntervaloPartidos('mes', undefined, HOY)
    if (semana.intervalo === 'temporada' || mes.intervalo === 'temporada') throw new Error('inesperado')
    expect(textoIntervaloPartidos(semana)).toBe('5 oct – 11 oct')
    expect(textoIntervaloPartidos(mes)).toBe('octubre de 2026')
  })

  it('corto (feature #741, panel móvil): el mes abreviado; la semana, igual', () => {
    const semana = resolverIntervaloPartidos('semana', undefined, HOY)
    const mes = resolverIntervaloPartidos('mes', undefined, HOY)
    if (semana.intervalo === 'temporada' || mes.intervalo === 'temporada') throw new Error('inesperado')
    expect(textoIntervaloPartidos(semana, true)).toBe('5 oct – 11 oct')
    expect(textoIntervaloPartidos(mes, true)).toBe('oct 2026')
  })
})
