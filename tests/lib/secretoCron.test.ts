import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { autorizadoComoCron } from '@/lib/auth/secretoCron'

// Techdebt #890: comprobación común de CRON_SECRET de las rutas de
// mantenimiento. Cada ruta prueba además su 401 en tests/api/.
const SECRETO = 'secreto-de-prueba'

function peticion(cabeceraAuth: string | null) {
  const headers = new Headers()
  if (cabeceraAuth !== null) headers.set('authorization', cabeceraAuth)
  return new Request('http://localhost/api/cron', { method: 'POST', headers })
}

beforeEach(() => {
  process.env.CRON_SECRET = SECRETO
})

afterEach(() => {
  delete process.env.CRON_SECRET
})

describe('autorizadoComoCron', () => {
  it('autoriza solo la cabecera Bearer con el secreto exacto', () => {
    expect(autorizadoComoCron(peticion(`Bearer ${SECRETO}`))).toBe(true)
  })

  it('rechaza sin cabecera, con otro secreto, con otra longitud o sin el prefijo Bearer', () => {
    expect(autorizadoComoCron(peticion(null))).toBe(false)
    expect(autorizadoComoCron(peticion('Bearer secreto-de-pruebb'))).toBe(false)
    expect(autorizadoComoCron(peticion(`Bearer ${SECRETO}x`))).toBe(false)
    expect(autorizadoComoCron(peticion(SECRETO))).toBe(false)
  })

  it('sin CRON_SECRET en el servidor no autoriza nunca, ni con la cabecera vacía', () => {
    delete process.env.CRON_SECRET
    expect(autorizadoComoCron(peticion(`Bearer ${SECRETO}`))).toBe(false)
    expect(autorizadoComoCron(peticion('Bearer '))).toBe(false)
  })
})
