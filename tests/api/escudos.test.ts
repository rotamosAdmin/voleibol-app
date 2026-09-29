import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from '@/app/api/escudos/[proveedor]/[clubIdExterno]/route'
import { peticionComo, peticionSinSesion } from '../setup/peticionComo'

// Issue #460: proxy del escudo de un club de un proveedor de competición
// sincronizado — mismo patrón de mock de fetch que
// tests/lib/FMVBAdapter.test.ts/RFEVBAdapter.test.ts, sin depender de las
// APIs reales. Issue #505: la ruta gana un segmento `[proveedor]` para
// distinguir entre FMVB/RFEVB (antes solo existía FMVB).
const URL_BASE_FMVB = 'https://intranet.fmvoley.com/api/'
const URL_BASE_RFEVB = 'https://rfevb.fontventa.com/api/'

beforeEach(() => {
  process.env.FMVB_API_BASE_URL = URL_BASE_FMVB
  process.env.RFEVB_API_BASE_URL = URL_BASE_RFEVB
})

afterEach(() => {
  vi.unstubAllGlobals()
  delete process.env.FMVB_API_BASE_URL
  delete process.env.RFEVB_API_BASE_URL
})

function invocar(proveedor: string, clubIdExterno: string) {
  return (request: Request) => GET(request, { params: Promise.resolve({ proveedor, clubIdExterno }) })
}

describe('GET /api/escudos/[proveedor]/[clubIdExterno]', () => {
  it('devuelve la imagen del escudo cuando fmvb responde ok', async () => {
    const bytes = new Uint8Array([1, 2, 3])
    const fetchMock = vi.fn(async (url: string | URL) => {
      expect(url.toString()).toBe(`${URL_BASE_FMVB}escudos/fotoEscudoClub?Id=21`)
      return new Response(bytes, { status: 200, headers: { 'Content-Type': 'image/png' } })
    })
    vi.stubGlobal('fetch', fetchMock)

    const response = await peticionComo('admin', invocar('fmvb', '21'))

    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('image/png')
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes)
  })

  it('devuelve la imagen del escudo cuando rfevb responde ok (issue #505)', async () => {
    const bytes = new Uint8Array([4, 5, 6])
    const fetchMock = vi.fn(async (url: string | URL) => {
      expect(url.toString()).toBe(`${URL_BASE_RFEVB}escudos/fotoEscudoClub?Id=9371`)
      return new Response(bytes, { status: 200, headers: { 'Content-Type': 'image/jpeg' } })
    })
    vi.stubGlobal('fetch', fetchMock)

    const response = await peticionComo('admin', invocar('rfevb', '9371'))

    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('image/jpeg')
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes)
  })

  it('devuelve 404 si el proveedor no encuentra el escudo', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 404 }))
    )

    const response = await peticionComo('admin', invocar('fmvb', 'id-inexistente'))

    expect(response.status).toBe(404)
  })

  // Issue #505: manual/csv no tienen proveedor de escudo — 404, no un error
  // de servidor, mismo criterio que un escudo no encontrado.
  it('devuelve 404 para un proveedor sin escudo (manual/csv)', async () => {
    const response = await peticionComo('admin', invocar('manual', '21'))

    expect(response.status).toBe(404)
  })

  it('sin sesión no se puede pedir un escudo', async () => {
    const response = await peticionSinSesion(invocar('fmvb', '21'))

    expect(response.status).toBe(401)
  })
})
