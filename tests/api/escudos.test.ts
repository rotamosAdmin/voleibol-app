import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from '@/app/api/escudos/[proveedor]/[clubIdExterno]/route'
import { obtenerEscudoDelProveedor } from '@/lib/competiciones/proveedores/construirAdaptador'
import { BUCKET_ESCUDOS } from '@/lib/competiciones/escudosGuardados'
import { peticionComo, peticionSinSesion } from '../setup/peticionComo'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

// Issue #460/#505: escudo de un club de un proveedor de competición
// sincronizado. Techdebt #738: ya no hace de proxy de la federación en cada
// petición — redirige al escudo guardado en el bucket `escudos` y solo lo
// pide a la federación la primera vez. La descarga en sí (FMVB/RFEVB) la
// prueban tests/lib/FMVBAdapter.test.ts y RFEVBAdapter.test.ts; aquí se
// simula `obtenerEscudoDelProveedor` para contar sus llamadas.
vi.mock('@/lib/competiciones/proveedores/construirAdaptador', async (original) => ({
  ...(await original<typeof import('@/lib/competiciones/proveedores/construirAdaptador')>()),
  obtenerEscudoDelProveedor: vi.fn(),
}))
const descargar = vi.mocked(obtenerEscudoDelProveedor)

// Storage simulado (techdebt #912: la integración no levanta Storage).
const URL_STORAGE = 'http://127.0.0.1:54321/storage/v1/object/public/'
vi.mock('@/lib/supabaseAdmin', () => ({
  crearClienteSupabaseAdmin: () => ({
    storage: {
      from: (bucket: string) => ({
        upload: async () => ({ error: null }),
        getPublicUrl: (ruta: string) => ({ data: { publicUrl: `${URL_STORAGE}${bucket}/${ruta}` } }),
      }),
    },
  }),
}))

const creados: string[] = []
function idClub(): string {
  const id = `t738-${randomUUID().slice(0, 8)}`
  creados.push(id)
  return id
}

afterAll(async () => {
  if (creados.length === 0) return
  await conTransaccionPropietario((client) =>
    client.query('delete from escudos_clubes where club_id_externo = any($1::text[])', [creados])
  )
})

beforeEach(() => {
  descargar.mockReset()
})

function invocar(proveedor: string, clubIdExterno: string) {
  return (request: Request) => GET(request, { params: Promise.resolve({ proveedor, clubIdExterno }) })
}

async function escudo(): Promise<{ cuerpo: ArrayBuffer; contentType: string }> {
  const png = await sharp({ create: { width: 40, height: 40, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } } })
    .png()
    .toBuffer()
  return { cuerpo: new Uint8Array(png).buffer, contentType: 'image/png' }
}

describe('GET /api/escudos/[proveedor]/[clubIdExterno]', () => {
  it('redirige al escudo guardado, con caché larga, y la segunda vez no lo pide a la federación', async () => {
    const id = idClub()
    descargar.mockResolvedValue(await escudo())

    const primera = await peticionComo('admin', invocar('fmvb', id))
    const segunda = await peticionComo('secretaria', invocar('fmvb', id))

    expect(primera.status).toBe(302)
    expect(primera.headers.get('Location')).toContain(`/storage/v1/object/public/${BUCKET_ESCUDOS}/fmvb/${id}.png`)
    expect(primera.headers.get('Cache-Control')).toContain('max-age=2592000')
    expect(segunda.headers.get('Location')).toBe(primera.headers.get('Location'))
    expect(descargar).toHaveBeenCalledTimes(1)
    expect(descargar).toHaveBeenCalledWith('fmvb', id)
  })

  it('cada proveedor guarda su propio escudo (issue #505)', async () => {
    const id = idClub()
    descargar.mockResolvedValue(await escudo())

    const response = await peticionComo('admin', invocar('rfevb', id))

    expect(response.headers.get('Location')).toContain(`/${BUCKET_ESCUDOS}/rfevb/${id}.png`)
  })

  it('devuelve 404 si el proveedor no tiene el escudo, sin volver a preguntarle en la siguiente petición', async () => {
    const id = idClub()
    descargar.mockResolvedValue(null)

    expect((await peticionComo('admin', invocar('fmvb', id))).status).toBe(404)
    expect((await peticionComo('admin', invocar('fmvb', id))).status).toBe(404)
    expect(descargar).toHaveBeenCalledTimes(1)
  })

  it('devuelve 404 si la federación no responde', async () => {
    descargar.mockRejectedValue(new Error('fetch failed'))

    expect((await peticionComo('admin', invocar('fmvb', idClub()))).status).toBe(404)
  })

  // Issue #505: manual/csv no tienen proveedor de escudo — 404, no un error
  // de servidor, mismo criterio que un escudo no encontrado.
  it('devuelve 404 para un proveedor sin escudo (manual/csv)', async () => {
    const response = await peticionComo('admin', invocar('manual', '21'))

    expect(response.status).toBe(404)
    expect(descargar).not.toHaveBeenCalled()
  })

  it('sin sesión no se puede pedir un escudo', async () => {
    const response = await peticionSinSesion(invocar('fmvb', '21'))

    expect(response.status).toBe(401)
  })
})
