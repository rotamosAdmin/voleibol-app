import { describe, it, expect } from 'vitest'
import { avisoDescartadoReciente, esDispositivoIos, esSafariIos } from '@/lib/instalarApp'

// Feature #1020: reglas del aviso para instalar la aplicación en el móvil.

const SAFARI_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
const CHROME_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0 Mobile/15E148 Safari/604.1'
const SAFARI_IPAD_COMO_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15'
const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36'

describe('esDispositivoIos', () => {
  it('reconoce iPhone y el iPad que se presenta como Mac (pantalla táctil)', () => {
    expect(esDispositivoIos(SAFARI_IPHONE, 5)).toBe(true)
    expect(esDispositivoIos(SAFARI_IPAD_COMO_MAC, 5)).toBe(true)
  })

  it('un Mac sin pantalla táctil y un Android no son iOS', () => {
    expect(esDispositivoIos(SAFARI_IPAD_COMO_MAC, 0)).toBe(false)
    expect(esDispositivoIos(CHROME_ANDROID, 5)).toBe(false)
  })
})

describe('esSafariIos', () => {
  it('Safari sí; Chrome en iOS no (no ofrece «Añadir a pantalla de inicio»)', () => {
    expect(esSafariIos(SAFARI_IPHONE)).toBe(true)
    expect(esSafariIos(CHROME_IPHONE)).toBe(false)
  })
})

describe('avisoDescartadoReciente', () => {
  const AHORA = Date.UTC(2026, 9, 27)
  const DIA = 24 * 60 * 60 * 1000

  it('sin valor guardado o con uno ilegible, no está descartado', () => {
    expect(avisoDescartadoReciente(null, AHORA)).toBe(false)
    expect(avisoDescartadoReciente('basura', AHORA)).toBe(false)
  })

  it('descartado hace menos de 30 días sigue oculto; a los 30 vuelve', () => {
    expect(avisoDescartadoReciente(String(AHORA - 29 * DIA), AHORA)).toBe(true)
    expect(avisoDescartadoReciente(String(AHORA - 30 * DIA), AHORA)).toBe(false)
  })

  it('una fecha futura (reloj cambiado) no oculta el aviso para siempre', () => {
    expect(avisoDescartadoReciente(String(AHORA + DIA), AHORA)).toBe(false)
  })
})
