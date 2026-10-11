import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { crearClienteSupabaseAdmin } from '@/lib/supabaseAdmin'
import {
  BUCKET_ESCUDOS,
  guardarEscudosQueFaltan,
  rutaEscudoGuardado,
  urlEscudoGuardado,
} from '@/lib/competiciones/escudosGuardados'
import { obtenerEscudoDelProveedor } from '@/lib/competiciones/proveedores/construirAdaptador'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

// Techdebt #738: los escudos de las federaciones se descargan una sola vez
// por club y se guardan en el bucket `escudos` + `escudos_clubes`. Nunca se
// llama a las APIs reales: se simula `obtenerEscudoDelProveedor` y se cuentan
// sus llamadas. Ids de club únicos por test; filas y ficheros se borran al
// final (docs/TESTING.md §"Limpieza de datos de prueba").
vi.mock('@/lib/competiciones/proveedores/construirAdaptador', async (original) => ({
  ...(await original<typeof import('@/lib/competiciones/proveedores/construirAdaptador')>()),
  obtenerEscudoDelProveedor: vi.fn(),
}))
const descargar = vi.mocked(obtenerEscudoDelProveedor)

const creados: { proveedorCode: string; clubIdExterno: string }[] = []
function idClub(proveedorCode = 'fmvb'): string {
  const clubIdExterno = `t738-${randomUUID().slice(0, 8)}`
  creados.push({ proveedorCode, clubIdExterno })
  return clubIdExterno
}

afterAll(async () => {
  if (creados.length === 0) return
  await crearClienteSupabaseAdmin()
    .storage.from(BUCKET_ESCUDOS)
    .remove(creados.map((c) => rutaEscudoGuardado(c.proveedorCode, c.clubIdExterno)))
  await conTransaccionPropietario((client) =>
    client.query('delete from escudos_clubes where club_id_externo = any($1::text[])', [creados.map((c) => c.clubIdExterno)])
  )
})

beforeEach(() => {
  descargar.mockReset()
})

async function escudoPng(lado: number): Promise<{ cuerpo: ArrayBuffer; contentType: string }> {
  const contenido = await sharp({ create: { width: lado, height: lado, channels: 4, background: { r: 15, g: 90, b: 42, alpha: 1 } } })
    .jpeg()
    .toBuffer()
  return { cuerpo: new Uint8Array(contenido).buffer, contentType: 'image/jpeg' }
}

async function fila(proveedorCode: string, clubIdExterno: string) {
  const { rows } = await conTransaccionPropietario((client) =>
    client.query<{ url: string | null; descargado_en: Date | null; intentado_en: Date }>(
      'select url, descargado_en, intentado_en from escudos_clubes where proveedor_code = $1 and club_id_externo = $2',
      [proveedorCode, clubIdExterno]
    )
  )
  return rows[0]
}

describe('urlEscudoGuardado (techdebt #738)', () => {
  it('la primera vez lo descarga, lo guarda normalizado (PNG, 128 px) y después ya no vuelve a pedirlo', async () => {
    const id = idClub()
    descargar.mockResolvedValue(await escudoPng(300))

    const url = await urlEscudoGuardado(conTransaccionSistema, 'fmvb', id)
    const otraVez = await urlEscudoGuardado(conTransaccionSistema, 'fmvb', id)

    expect(url).toContain(`/storage/v1/object/public/${BUCKET_ESCUDOS}/fmvb/${id}.png`)
    expect(otraVez).toBe(url)
    expect(descargar).toHaveBeenCalledTimes(1)
    expect((await fila('fmvb', id)).descargado_en).not.toBeNull()

    const respuesta = await fetch(url!)
    expect(respuesta.ok).toBe(true)
    const meta = await sharp(Buffer.from(await respuesta.arrayBuffer())).metadata()
    expect(meta.format).toBe('png')
    expect(meta.width).toBe(128)
  })

  it('un club sin escudo no se reintenta hasta pasados 7 días', async () => {
    const id = idClub()
    descargar.mockResolvedValue(null)

    expect(await urlEscudoGuardado(conTransaccionSistema, 'fmvb', id)).toBeNull()
    expect(await urlEscudoGuardado(conTransaccionSistema, 'fmvb', id)).toBeNull()
    expect(descargar).toHaveBeenCalledTimes(1)
    expect(await fila('fmvb', id)).toMatchObject({ url: null, descargado_en: null })

    await conTransaccionPropietario((client) =>
      client.query(`update escudos_clubes set intentado_en = now() - interval '8 days' where club_id_externo = $1`, [id])
    )
    descargar.mockResolvedValue(await escudoPng(64))

    expect(await urlEscudoGuardado(conTransaccionSistema, 'fmvb', id)).toContain(`/fmvb/${id}.png`)
    expect(descargar).toHaveBeenCalledTimes(2)
  })

  it('una respuesta que no es una imagen cuenta como "sin escudo"', async () => {
    const id = idClub()
    descargar.mockResolvedValue({ cuerpo: new TextEncoder().encode('<html>').buffer as ArrayBuffer, contentType: 'text/html' })

    expect(await urlEscudoGuardado(conTransaccionSistema, 'fmvb', id)).toBeNull()
    expect((await fila('fmvb', id)).url).toBeNull()
  })

  it('un fallo de red no se registra: se vuelve a intentar en la siguiente petición', async () => {
    const id = idClub()
    descargar.mockRejectedValue(new Error('fetch failed'))

    await expect(urlEscudoGuardado(conTransaccionSistema, 'fmvb', id)).rejects.toThrow('fetch failed')
    expect(await fila('fmvb', id)).toBeUndefined()
  })

  it('ni proveedores sin escudos ni ids no válidos llegan a la federación ni a la tabla', async () => {
    const id = idClub('manual')

    expect(await urlEscudoGuardado(conTransaccionSistema, 'manual', id)).toBeNull()
    expect(await urlEscudoGuardado(conTransaccionSistema, 'fmvb', '../otro')).toBeNull()
    expect(descargar).not.toHaveBeenCalled()
    expect(await fila('manual', id)).toBeUndefined()
  })

  it('dos peticiones simultáneas del mismo club no fallan ni duplican la fila', async () => {
    const id = idClub()
    descargar.mockResolvedValue(await escudoPng(100))

    const [a, b] = await Promise.all([
      urlEscudoGuardado(conTransaccionSistema, 'fmvb', id),
      urlEscudoGuardado(conTransaccionSistema, 'fmvb', id),
    ])

    expect(a).toContain(`/fmvb/${id}.png`)
    expect(b).toBe(a)
    const { rows } = await conTransaccionPropietario((client) =>
      client.query('select 1 from escudos_clubes where club_id_externo = $1', [id])
    )
    expect(rows).toHaveLength(1)
  })
})

describe('guardarEscudosQueFaltan (techdebt #738)', () => {
  it('solo descarga, una vez cada uno, los que no están guardados ni marcados sin escudo', async () => {
    const guardado = idClub()
    const sinEscudoReciente = idClub()
    const nuevo = idClub()
    await conTransaccionPropietario((client) =>
      client.query(
        `insert into escudos_clubes (proveedor_code, club_id_externo, url, descargado_en)
         values ('fmvb', $1, 'http://127.0.0.1/escudo.png', now()), ('fmvb', $2, null, null)`,
        [guardado, sinEscudoReciente]
      )
    )
    descargar.mockResolvedValue(await escudoPng(64))

    await guardarEscudosQueFaltan(conTransaccionSistema, 'fmvb', [guardado, nuevo, null, sinEscudoReciente, nuevo])

    expect(descargar).toHaveBeenCalledTimes(1)
    expect(descargar).toHaveBeenCalledWith('fmvb', nuevo)
    expect((await fila('fmvb', nuevo)).url).toContain(`/fmvb/${nuevo}.png`)
  })

  it('un escudo que falla no impide guardar el resto, y nunca lanza', async () => {
    const falla = idClub()
    const bien = idClub()
    const png = await escudoPng(64)
    descargar.mockImplementation(async (_proveedor, id) => {
      if (id === falla) throw new Error('fetch failed')
      return png
    })
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    await expect(guardarEscudosQueFaltan(conTransaccionSistema, 'fmvb', [falla, bien])).resolves.toBeUndefined()

    expect(await fila('fmvb', falla)).toBeUndefined()
    expect((await fila('fmvb', bien)).url).toContain(`/fmvb/${bien}.png`)
  })
})
