import { describe, it, expect } from 'vitest'
import { PALETA_POR_DEFECTO } from '@/lib/paletaClub'
import { coloresDeLiga, paletaDeLiga, validarColoresLiga } from '@/lib/ligas/coloresLiga'

// Feature #1026: los colores de la página pública del acta son los de la liga.

describe('paletaDeLiga', () => {
  it('sin colores es la paleta de serie, no la del club', () => {
    expect(paletaDeLiga({ primario: null, secundario: null })).toEqual(PALETA_POR_DEFECTO)
  })

  it('sustituye solo el primario y el secundario', () => {
    expect(paletaDeLiga({ primario: '#0F1F3D', secundario: '#F26A00' })).toEqual({
      ...PALETA_POR_DEFECTO,
      primario: '#0F1F3D',
      secundario: '#F26A00',
    })
  })
})

describe('coloresDeLiga', () => {
  it('normaliza lo guardado y deja pasar null', () => {
    expect(coloresDeLiga('#0F1F3D', null)).toEqual({ primario: '#0F1F3D', secundario: null })
  })
})

describe('validarColoresLiga', () => {
  it('vacío o ausente es sin color', () => {
    expect(validarColoresLiga('', '  ')).toEqual({ ok: true, colores: { primario: null, secundario: null } })
    expect(validarColoresLiga(null, undefined)).toEqual({ ok: true, colores: { primario: null, secundario: null } })
  })

  it('normaliza a #RRGGBB en mayúsculas (corto, sin almohadilla)', () => {
    expect(validarColoresLiga('#0f1f3d', 'f60')).toEqual({ ok: true, colores: { primario: '#0F1F3D', secundario: '#FF6600' } })
  })

  it('señala el campo que no es un color', () => {
    expect(validarColoresLiga('azul', '#F26A00')).toMatchObject({ ok: false, errores: { colorPrimario: expect.any(String) } })
    expect(validarColoresLiga('#0F1F3D', 12)).toMatchObject({ ok: false, errores: { colorSecundario: expect.any(String) } })
  })

  it('rechaza un primario sin contraste con el texto blanco y un secundario sin contraste con el texto', () => {
    expect(validarColoresLiga('#FFFF99', null)).toMatchObject({ ok: false, errores: { colorPrimario: expect.any(String) } })
    expect(validarColoresLiga(null, '#111111')).toMatchObject({ ok: false, errores: { colorSecundario: expect.any(String) } })
  })

  it('acepta el marino y el naranja de la Liga Super Senior', () => {
    expect(validarColoresLiga('#0F1F3D', '#F26A00').ok).toBe(true)
  })
})
