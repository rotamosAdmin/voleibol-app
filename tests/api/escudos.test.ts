import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from '@/app/api/escudos/[clubIdExterno]/route'
import { peticionComo, peticionSinSesion } from '../setup/peticionComo'

// Issue #460: proxy del escudo de un club de FMVB — mismo patrón de mock de
// fetch que tests/lib/FMVBAdapter.test.ts, sin depender de intranet.fmvoley.com real.
const URL_BASE = 'https://intranet.fmvoley.com/api/'

beforeEach(() => {
  process.env.FMVB_API_BASE_URL = URL_BASE
})

afterEach(() => {
  vi.unstubAllGlobals()
  delete process.env.FMVB_API_BASE_URL
})

function invocar(clubIdExterno: string) {
  return (request: Request) => GET(request, { params: Promise.resolve({ clubIdExterno }) })
}

describe('GET /api/escudos/[clubIdExterno]', () => {
  it('devuelve la imagen del escudo cuando FMVB responde ok', async () => {
    const bytes = new Uint8Array([1, 2, 3])
    const fetchMock = vi.fn(async (url: string | URL) => {
      expect(url.toString()).toBe(`${URL_BASE}escudos/fotoEscudoClub?Id=21`)
      return new Response(bytes, { status: 200, headers: { 'Content-Type': 'image/png' } })
    })
    vi.stubGlobal('fetch', fetchMock)

    const response = await peticionComo('admin', invocar('21'))

    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('image/png')
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes)
  })

  it('devuelve 404 si FMVB no encuentra el escudo', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 404 }))
    )

    const response = await peticionComo('admin', invocar('id-inexistente'))

    expect(response.status).toBe(404)
  })

  it('sin sesión no se puede pedir un escudo', async () => {
    const response = await peticionSinSesion(invocar('21'))

    expect(response.status).toBe(401)
  })
})
