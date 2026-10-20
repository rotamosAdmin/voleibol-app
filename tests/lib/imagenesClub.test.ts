import { describe, it, expect, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { leerContenidoImagenClub, procesarImagenClub, rutaEnBucketClub, versionIconoClub } from '@/lib/imagenesClub'

// Feature #672: validación del contenido real de las imágenes del club
// (`sharp`, no el `type` que manda el cliente) y su recodificación.

vi.mock('@/lib/supabaseAdmin', () => ({ crearClienteSupabaseAdmin: vi.fn() }))

async function imagen(formato: 'png' | 'jpeg' | 'webp', lado: number): Promise<Blob> {
  const contenido = await sharp({
    create: { width: lado, height: lado, channels: 4, background: { r: 15, g: 90, b: 42, alpha: 0.5 } },
  })
    .toFormat(formato)
    .toBuffer()
  return new Blob([new Uint8Array(contenido)])
}

describe('procesarImagenClub', () => {
  it('reduce el escudo a 512 px como máximo y lo deja en PNG con transparencia', async () => {
    const resultado = await procesarImagenClub(await imagen('webp', 800), 'escudo')

    expect(resultado.ok).toBe(true)
    if (!resultado.ok) return
    const meta = await sharp(resultado.imagen.contenido).metadata()
    expect(resultado.imagen.tipo).toBe('image/png')
    expect(meta.format).toBe('png')
    expect(meta.width).toBe(512)
    expect(meta.hasAlpha).toBe(true)
  })

  it('convierte la imagen del login a JPEG sin agrandarla', async () => {
    const resultado = await procesarImagenClub(await imagen('png', 300), 'login')

    expect(resultado.ok).toBe(true)
    if (!resultado.ok) return
    const meta = await sharp(resultado.imagen.contenido).metadata()
    expect(resultado.imagen.extension).toBe('jpg')
    expect(meta.format).toBe('jpeg')
    expect(meta.width).toBe(300)
  })

  it('rechaza un archivo que no es una imagen aunque diga serlo', async () => {
    const falso = new Blob(['<svg onload="alert(1)"></svg>'], { type: 'image/png' })

    expect(await procesarImagenClub(falso, 'escudo')).toEqual({
      ok: false,
      error: 'Escudo del club: el archivo no es una imagen PNG, JPG o WEBP válida.',
    })
  })

  it('rechaza un archivo vacío o mayor que el máximo ya reducido', async () => {
    expect((await procesarImagenClub(new Blob([]), 'login')).ok).toBe(false)
    expect((await procesarImagenClub(new Blob([new Uint8Array(451 * 1024)]), 'login')).ok).toBe(false)
  })
})

describe('rutaEnBucketClub', () => {
  it('solo reconoce URLs del bucket club', () => {
    expect(rutaEnBucketClub('http://127.0.0.1:54321/storage/v1/object/public/club/escudo-abc.png')).toBe('escudo-abc.png')
    expect(rutaEnBucketClub('/escudo.png')).toBeNull()
    expect(rutaEnBucketClub('http://127.0.0.1:54321/storage/v1/object/public/incidencias/x.png')).toBeNull()
    expect(rutaEnBucketClub(null)).toBeNull()
  })
})

describe('versionIconoClub', () => {
  it('cambia con el escudo', () => {
    expect(versionIconoClub('/escudo.png')).not.toBe(versionIconoClub('/otro.png'))
    expect(versionIconoClub('/escudo.png')).toBe(versionIconoClub('/escudo.png'))
  })
})

// Una imagen guardada como ruta de public/ (`/<fichero>`) se lee del disco. No queda
// ninguna imagen de club en public/, así que se crea una temporal y se borra siempre.
describe('leerContenidoImagenClub con una ruta de public/', () => {
  it('lee el fichero de public/ y devuelve null si no existe', async () => {
    const nombre = `prueba-imagen-${randomUUID()}.png`
    const ruta = path.join(process.cwd(), 'public', nombre)
    const contenido = Buffer.from(await (await imagen('png', 8)).arrayBuffer())
    await writeFile(ruta, contenido)
    try {
      expect(await leerContenidoImagenClub(`/${nombre}`)).toEqual(contenido)
    } finally {
      await rm(ruta, { force: true })
    }
    expect(await leerContenidoImagenClub(`/${nombre}`)).toBeNull()
  })
})
