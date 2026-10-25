import { describe, it, expect } from 'vitest'
import { REGLAS_LIGA_POR_DEFECTO, resumenReglasLiga, validarNombreLiga, validarReglasLiga } from '@/lib/ligas/reglasLiga'

// Feature #828: validación pura de una liga y de las reglas de su edición.

describe('validarReglasLiga', () => {
  it('acepta las reglas por defecto (3 sets, 25, 15, diferencia 2, 60 min)', () => {
    expect(validarReglasLiga(REGLAS_LIGA_POR_DEFECTO)).toEqual({ ok: true, reglas: REGLAS_LIGA_POR_DEFECTO })
  })

  it('acepta números como texto del formulario', () => {
    const resultado = validarReglasLiga({ setsPartido: '5', puntosSet: '21', puntosSetDecisivo: '15', diferenciaMinima: '2', duracionPartidoMin: '90', tiemposMuertosSet: '1' })
    expect(resultado).toEqual({
      ok: true,
      reglas: { setsPartido: 5, puntosSet: 21, puntosSetDecisivo: 15, diferenciaMinima: 2, duracionPartidoMin: 90, tiemposMuertosSet: 1 },
    })
  })

  it('rechaza sets distintos de 1, 3 o 5', () => {
    const resultado = validarReglasLiga({ ...REGLAS_LIGA_POR_DEFECTO, setsPartido: 4 })
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(Object.keys(resultado.errores)).toEqual(['setsPartido'])
  })

  it.each([
    ['puntosSet', 0],
    ['puntosSet', 100],
    ['puntosSetDecisivo', 0],
    ['diferenciaMinima', 0],
    ['diferenciaMinima', 11],
    ['duracionPartidoMin', 9],
    ['duracionPartidoMin', 301],
    ['duracionPartidoMin', 'abc'],
    ['duracionPartidoMin', '45.5'],
    ['tiemposMuertosSet', -1],
    ['tiemposMuertosSet', 6],
    ['tiemposMuertosSet', ''],
    ['puntosSet', ''],
    ['puntosSet', null],
  ])('rechaza %s = %s', (campo, valor) => {
    const resultado = validarReglasLiga({ ...REGLAS_LIGA_POR_DEFECTO, [campo]: valor })
    expect(resultado.ok).toBe(false)
    if (!resultado.ok) expect(resultado.errores).toHaveProperty(campo)
  })

  it('los tiempos muertos por set van de 0 a 5, 2 por defecto (feature #1019)', () => {
    expect(REGLAS_LIGA_POR_DEFECTO.tiemposMuertosSet).toBe(2)
    expect(validarReglasLiga({ ...REGLAS_LIGA_POR_DEFECTO, tiemposMuertosSet: 0 }).ok).toBe(true)
    expect(validarReglasLiga({ ...REGLAS_LIGA_POR_DEFECTO, tiemposMuertosSet: '5' }).ok).toBe(true)
  })

  it('el set de desempate no puede pedir más puntos que un set normal', () => {
    const resultado = validarReglasLiga({ ...REGLAS_LIGA_POR_DEFECTO, puntosSet: 15, puntosSetDecisivo: 25 })
    expect(resultado).toMatchObject({ ok: false, errores: { puntosSetDecisivo: expect.stringContaining('No puede superar') } })
  })

  it('ignora las claves desconocidas y tolera una entrada que no es un objeto', () => {
    const resultado = validarReglasLiga({ ...REGLAS_LIGA_POR_DEFECTO, formato: 'ida_vuelta', id: 'x' })
    expect(resultado).toEqual({ ok: true, reglas: REGLAS_LIGA_POR_DEFECTO })
    expect(validarReglasLiga(null).ok).toBe(false)
  })
})

describe('validarNombreLiga', () => {
  it('recorta y compacta espacios', () => {
    expect(validarNombreLiga('  Liga   de  Adultos ')).toEqual({ ok: true, nombre: 'Liga de Adultos' })
  })

  it('exige nombre y limita su longitud', () => {
    expect(validarNombreLiga('   ').ok).toBe(false)
    expect(validarNombreLiga(undefined).ok).toBe(false)
    expect(validarNombreLiga('a'.repeat(81)).ok).toBe(false)
    expect(validarNombreLiga('a'.repeat(80)).ok).toBe(true)
  })
})

describe('resumenReglasLiga', () => {
  it('resume las reglas en una línea', () => {
    expect(resumenReglasLiga(REGLAS_LIGA_POR_DEFECTO)).toBe('3 sets · 25 pts (15 el desempate) · dif. 2 · 60 min · 2 t. muertos')
  })
})
