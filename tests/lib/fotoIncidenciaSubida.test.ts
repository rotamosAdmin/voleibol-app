import { describe, it, expect } from 'vitest'
import { ERROR_FOTO_NO_VALIDA, procesarFotoIncidencia } from '@/lib/fotoIncidenciaSubida'
import { dimensiones, jpegConExif, pngDePrueba, tieneExif } from '../setup/fotosDePrueba'

// Techdebt #906: lo que llega a Storage es la foto recodificada, no el archivo recibido.
describe('procesarFotoIncidencia', () => {
  it('quita el EXIF (GPS incluido) y devuelve JPEG', async () => {
    const original = await jpegConExif(1200, 800)
    expect(await tieneExif(original)).toBe(true)

    const resultado = await procesarFotoIncidencia(new Blob([new Uint8Array(original)], { type: 'image/jpeg' }))

    expect(resultado.ok).toBe(true)
    if (!resultado.ok) return
    expect(resultado.foto).toMatchObject({ tipo: 'image/jpeg', extension: 'jpg' })
    expect(await tieneExif(resultado.foto.contenido)).toBe(false)
    expect(resultado.foto.contenido.includes(Buffer.from('Telefono'))).toBe(false)
  })

  it('reduce el lado mayor a 1600 px y no amplía las pequeñas', async () => {
    const grande = await procesarFotoIncidencia(new Blob([new Uint8Array(await jpegConExif(2400, 1800))]))
    const pequena = await procesarFotoIncidencia(new Blob([new Uint8Array(await jpegConExif(400, 300))]))

    if (!grande.ok || !pequena.ok) throw new Error('debían procesarse')
    expect(await dimensiones(grande.foto.contenido)).toEqual({ ancho: 1600, alto: 1200, formato: 'jpeg' })
    expect(await dimensiones(pequena.foto.contenido)).toEqual({ ancho: 400, alto: 300, formato: 'jpeg' })
  })

  it('un PNG se convierte a JPEG', async () => {
    const resultado = await procesarFotoIncidencia(new Blob([new Uint8Array(await pngDePrueba())], { type: 'image/png' }))

    if (!resultado.ok) throw new Error('debía procesarse')
    expect((await dimensiones(resultado.foto.contenido)).formato).toBe('jpeg')
  })

  it('un fichero que no es imagen se rechaza aunque declare image/jpeg', async () => {
    const resultado = await procesarFotoIncidencia(new File(['<html>no soy una foto</html>'], 'foto.jpg', { type: 'image/jpeg' }))

    expect(resultado).toEqual({ ok: false, error: ERROR_FOTO_NO_VALIDA })
  })

  it('una imagen de un formato no admitido (GIF) se rechaza', async () => {
    const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')

    const resultado = await procesarFotoIncidencia(new File([new Uint8Array(gif)], 'a.jpg', { type: 'image/jpeg' }))

    expect(resultado).toEqual({ ok: false, error: ERROR_FOTO_NO_VALIDA })
  })

  it('una cabecera JPEG con datos corruptos se rechaza', async () => {
    const original = await jpegConExif(800, 600)
    const corrupta = Buffer.concat([original.subarray(0, 200), Buffer.alloc(2000, 0)])

    const resultado = await procesarFotoIncidencia(new Blob([new Uint8Array(corrupta)], { type: 'image/jpeg' }))

    expect(resultado.ok).toBe(false)
  })

  it('rechaza un archivo vacío y uno de más de 1 MB', async () => {
    expect(await procesarFotoIncidencia(new Blob([]))).toEqual({ ok: false, error: 'La foto está vacía.' })

    const grande = await procesarFotoIncidencia(new Blob([new Uint8Array(1024 * 1024 + 1)], { type: 'image/jpeg' }))
    expect(grande.ok).toBe(false)
  })
})
