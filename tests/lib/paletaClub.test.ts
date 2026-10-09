import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  comprobarContraste,
  cssPaleta,
  DEFINICION_ROLES,
  esPaletaPorDefecto,
  formatearRatio,
  normalizarHex,
  PALETA_POR_DEFECTO,
  paletaDesdeBD,
  ratioContraste,
  ROLES_PALETA,
  validarPaleta,
} from '@/lib/paletaClub'

// Feature #673 (Ajustes › Apariencia): roles editables, formato, contraste
// y la regla CSS que redefine los tokens de @theme.

describe('paletaClub', () => {
  it('cada rol por defecto coincide con su token de @theme en app/globals.css', () => {
    const css = readFileSync(join(process.cwd(), 'app/globals.css'), 'utf8')
    for (const rol of ROLES_PALETA) {
      const { variable, porDefecto } = DEFINICION_ROLES[rol]
      const encontrado = css.match(new RegExp(`${variable}:\\s*(#[0-9A-Fa-f]{6});`))
      expect(encontrado?.[1].toUpperCase(), variable).toBe(porDefecto)
    }
  })

  it('no incluye lima ni los colores semánticos', () => {
    const variables = ROLES_PALETA.map((rol) => DEFINICION_ROLES[rol].variable)
    for (const fuera of ['--color-lima', '--color-success', '--color-warning', '--color-danger', '--color-info']) {
      expect(variables).not.toContain(fuera)
    }
  })

  it('normaliza el hexadecimal y rechaza lo que no lo es', () => {
    expect(normalizarHex('#0f5a2a')).toBe('#0F5A2A')
    expect(normalizarHex(' 0f5a2a ')).toBe('#0F5A2A')
    expect(normalizarHex('#abc')).toBe('#AABBCC')
    for (const invalido of ['', '#12345', '#GGGGGG', 'rojo', '#0F5A2A80', 'red;}']) {
      expect(normalizarHex(invalido), invalido).toBeNull()
    }
  })

  it('calcula el contraste WCAG', () => {
    expect(ratioContraste('#FFFFFF', '#000000')).toBeCloseTo(21, 5)
    expect(ratioContraste('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2)
    expect(formatearRatio(4.4999)).toBe('4,49:1')
  })

  it('la paleta por defecto se puede guardar; el gris de bordes solo genera aviso', () => {
    expect(validarPaleta(PALETA_POR_DEFECTO)).toEqual({ ok: true, paleta: PALETA_POR_DEFECTO })
    const fallidas = comprobarContraste(PALETA_POR_DEFECTO).filter((c) => !c.ok)
    expect(fallidas.map((c) => c.id)).toEqual(['bordes-tarjetas'])
    expect(fallidas[0].bloquea).toBe(false)
  })

  it('rechaza colores inválidos o ausentes señalando cada rol', () => {
    const resultado = validarPaleta({ ...PALETA_POR_DEFECTO, primario: '#12', fondo: undefined })
    expect(resultado.ok).toBe(false)
    if (resultado.ok) return
    expect(Object.keys(resultado.errores).sort()).toEqual(['fondo', 'primario'])
  })

  it('bloquea un texto por debajo de 4,5:1 y lo señala en los roles implicados', () => {
    const resultado = validarPaleta({ ...PALETA_POR_DEFECTO, primario: '#8CC63F' })
    expect(resultado.ok).toBe(false)
    if (resultado.ok) return
    expect(resultado.errores.primario).toMatch(/^Texto blanco sobre el color primario: \d,\d\d:1 \(mínimo 4,5:1\)\.$/)
    expect(resultado.errores.tarjetas).toMatch(/Texto en color primario sobre las tarjetas/)
  })

  it('un contraste de controles bajo 3:1 no impide guardar', () => {
    const paleta = { ...PALETA_POR_DEFECTO, primario: '#6B6B6B', fondo: '#7F7F7F', textoSecundario: '#111111' }
    const foco = comprobarContraste(paleta).find((c) => c.id === 'foco-fondo')!
    expect(foco.ok).toBe(false)
    expect(validarPaleta(paleta).ok).toBe(true)
  })

  it('completa con los valores por defecto lo que falte o no sea válido en la BD', () => {
    expect(paletaDesdeBD(null)).toEqual(PALETA_POR_DEFECTO)
    expect(paletaDesdeBD({ primario: '#123456', fondo: 'x', otro: '#000000' })).toEqual({ ...PALETA_POR_DEFECTO, primario: '#123456' })
    expect(esPaletaPorDefecto(paletaDesdeBD({}))).toBe(true)
  })

  it('genera la regla :root con las variables de cada rol', () => {
    const css = cssPaleta({ ...PALETA_POR_DEFECTO, primario: '#123456' })
    expect(css.startsWith(':root{')).toBe(true)
    expect(css).toContain('--color-club:#123456')
    expect(css).toContain('--color-line:#D8D5CF')
    expect(css).not.toContain('<')
  })
})
