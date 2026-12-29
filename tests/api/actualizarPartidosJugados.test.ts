import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from '@/app/api/actualizar-partidos-jugados/route'
import { actualizarPartidosJugados } from '@/lib/competiciones/actualizarPartidosJugados'
import { recogerMarcadoresPendientes } from '@/lib/marcador/recogida'

// Feature #601: la pauta de intentos y la alerta las prueba
// tests/lib/actualizarPartidosJugados.test.ts; aquí, solo el secreto y la
// respuesta del endpoint.
vi.mock('@/lib/competiciones/actualizarPartidosJugados', () => ({
  actualizarPartidosJugados: vi.fn(async () => ({ sincronizadas: 2, errores: 1, alertas: ['a'] })),
}))

// Feature #1110: la recogida del marcador en directo la prueba tests/lib/marcadorRecogida.test.ts.
vi.mock('@/lib/marcador/recogida', () => ({ recogerMarcadoresPendientes: vi.fn(async () => {}) }))

const SECRETO = 'secreto-de-prueba'

function peticion(cabeceraAuth: string | null) {
  const headers = new Headers()
  if (cabeceraAuth !== null) headers.set('authorization', cabeceraAuth)
  return new Request('http://localhost/api/actualizar-partidos-jugados', { method: 'POST', headers })
}

beforeEach(() => {
  process.env.CRON_SECRET = SECRETO
  vi.mocked(actualizarPartidosJugados).mockClear()
  vi.mocked(recogerMarcadoresPendientes).mockClear()
})

afterEach(() => {
  delete process.env.CRON_SECRET
})

describe('POST /api/actualizar-partidos-jugados', () => {
  it('rechaza la petición sin cabecera, con otro secreto o sin CRON_SECRET en el servidor', async () => {
    expect((await POST(peticion(null))).status).toBe(401)
    expect((await POST(peticion('Bearer secreto-incorrecto'))).status).toBe(401)
    delete process.env.CRON_SECRET
    expect((await POST(peticion(`Bearer ${SECRETO}`))).status).toBe(401)
    expect(actualizarPartidosJugados).not.toHaveBeenCalled()
    expect(recogerMarcadoresPendientes).not.toHaveBeenCalled()
  })

  it('con el secreto correcto, actualiza y responde con el recuento', async () => {
    const response = await POST(peticion(`Bearer ${SECRETO}`))

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, sincronizadas: 2, errores: 1, alertas: 1 })
    expect(recogerMarcadoresPendientes).toHaveBeenCalledTimes(1)
  })

  it('si falla, responde 500 sin enseñar el detalle del error', async () => {
    vi.mocked(actualizarPartidosJugados).mockRejectedValueOnce(new Error('sin conexión'))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const response = await POST(peticion(`Bearer ${SECRETO}`))

    expect(response.status).toBe(500)
    const { error } = await response.json()
    expect(error).toContain('Inténtalo de nuevo')
    expect(error).not.toContain('sin conexión')
  })
})
