import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { configuracionMarcador } from '@/lib/marcador/configuracion'
import { consultarPartidoMarcador, crearPartidoMarcador, ESPERA_MAXIMA_MARCADOR_MS } from '@/lib/marcador/cliente'
import { marcadorDisponible } from '@/lib/marcador/disponible'

// Feature #1108: configuración, cliente y disponibilidad del marcador en
// directo. Sin red (`fetch` simulado) y sin base (el ajuste del club, también).

const obtenerMarcadorDirectoClub = vi.fn()
vi.mock('@/lib/club', () => ({ obtenerMarcadorDirectoClub: () => obtenerMarcadorDirectoClub() }))

const fetchSimulado = vi.fn()

const PARTIDO = { id: 'p1', teams: { A: { name: 'Local' }, B: { name: 'Visitante' } }, bestOf: 5 as const }

beforeEach(() => {
  vi.stubEnv('MARCADOR_URL', 'https://marcador.example/')
  vi.stubEnv('MARCADOR_TOKEN', 'credencial-de-prueba')
  vi.stubGlobal('fetch', fetchSimulado)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  fetchSimulado.mockReset()
  obtenerMarcadorDirectoClub.mockReset().mockResolvedValue(true)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('configuracionMarcador', () => {
  it('con las dos variables, el origen sin barra final y la credencial', () => {
    expect(configuracionMarcador()).toEqual({ url: 'https://marcador.example', token: 'credencial-de-prueba' })
  })

  it.each([
    ['MARCADOR_URL', ''],
    ['MARCADOR_TOKEN', ''],
    ['MARCADOR_URL', 'no es una url'],
    ['MARCADOR_URL', 'http://marcador.example'],
  ])('sin configurar si %s vale %j', (variable, valor) => {
    vi.stubEnv(variable, valor)
    expect(configuracionMarcador()).toBeNull()
  })

  it('admite http contra la propia máquina', () => {
    vi.stubEnv('MARCADOR_URL', 'http://localhost:3001')
    expect(configuracionMarcador()?.url).toBe('http://localhost:3001')
  })
})

describe('marcadorDisponible', () => {
  it('exige el ajuste del club y las variables', async () => {
    expect(await marcadorDisponible()).toBe(true)

    obtenerMarcadorDirectoClub.mockResolvedValue(false)
    expect(await marcadorDisponible()).toBe(false)

    obtenerMarcadorDirectoClub.mockResolvedValue(true)
    vi.stubEnv('MARCADOR_TOKEN', '')
    expect(await marcadorDisponible()).toBe(false)
  })
})

describe('cliente del marcador', () => {
  const ENLACES = { code: 'ABC', editUrl: 'https://marcador.example/e', followUrl: 'https://marcador.example/s' }

  it('crea un partido con la credencial, la clave de edición y un tiempo máximo', async () => {
    const tiempoMaximo = vi.spyOn(AbortSignal, 'timeout')
    fetchSimulado.mockResolvedValue(new Response(JSON.stringify(ENLACES), { status: 201 }))

    expect(await crearPartidoMarcador(PARTIDO, 'clave')).toEqual({ ok: true, datos: ENLACES })

    const [url, opciones] = fetchSimulado.mock.calls[0]
    expect(url).toBe('https://marcador.example/api/partner/matches')
    expect(opciones).toMatchObject({ method: 'POST', redirect: 'error', body: JSON.stringify(PARTIDO) })
    expect(opciones.headers).toMatchObject({ Authorization: 'Bearer credencial-de-prueba', 'X-Edit-Key': 'clave' })
    expect(tiempoMaximo).toHaveBeenCalledWith(ESPERA_MAXIMA_MARCADOR_MS)
  })

  it('consulta un partido', async () => {
    fetchSimulado.mockResolvedValue(new Response(JSON.stringify({ code: 'ABC', status: 'playing' })))

    expect(await consultarPartidoMarcador('p/1', 'clave')).toMatchObject({ ok: true, datos: { status: 'playing' } })
    expect(fetchSimulado.mock.calls[0][0]).toBe('https://marcador.example/api/partner/matches/p%2F1')
    expect(fetchSimulado.mock.calls[0][1].method).toBe('GET')
  })

  it.each([
    [401, 'credencial'],
    [403, 'rechazado'],
    [500, 'error'],
  ])('un %i no lanza: motivo «%s»', async (status, motivo) => {
    fetchSimulado.mockResolvedValue(new Response('', { status }))
    expect(await consultarPartidoMarcador('p1', 'clave')).toEqual({ ok: false, motivo })
  })

  it('si el marcador no responde o devuelve algo que no es JSON, no lanza', async () => {
    fetchSimulado.mockRejectedValueOnce(new DOMException('tiempo agotado', 'TimeoutError'))
    expect(await consultarPartidoMarcador('p1', 'clave')).toEqual({ ok: false, motivo: 'sin-respuesta' })

    fetchSimulado.mockResolvedValueOnce(new Response('<html>'))
    expect(await consultarPartidoMarcador('p1', 'clave')).toEqual({ ok: false, motivo: 'sin-respuesta' })
  })

  it('sin configurar no hace ninguna petición', async () => {
    vi.stubEnv('MARCADOR_URL', '')
    expect(await crearPartidoMarcador(PARTIDO, 'clave')).toEqual({ ok: false, motivo: 'sin-configurar' })
    expect(fetchSimulado).not.toHaveBeenCalled()
  })
})
