import { describe, it, expect, vi, beforeEach } from 'vitest'
import { subirFotoCierre } from '@/lib/pabellones/fotosCierre'
import { ERROR_FOTO_NO_VALIDA } from '@/lib/fotoIncidenciaSubida'
import { dimensiones, jpegConExif, tieneExif } from '../setup/fotosDePrueba'

// Techdebt #906: la foto de la checklist de cierre también se sube recodificada.
// Storage se mockea (el bucket no existe en local, ver tests/lib/incidenciasActions.test.ts).
const storageUpload = vi.fn()
vi.mock('@/lib/supabaseAdmin', () => ({
  crearClienteSupabaseAdmin: () => ({ storage: { from: () => ({ upload: storageUpload }) } }),
}))

const PABELLON = '3f2c1a0e-0000-4000-8000-000000000001'

beforeEach(() => {
  storageUpload.mockReset().mockResolvedValue({ error: null })
})

describe('subirFotoCierre', () => {
  it('sube un JPEG sin EXIF y reducido, con extensión .jpg', async () => {
    const foto = new File([new Uint8Array(await jpegConExif(3000, 2000))], 'IMG.png', { type: 'image/png' })

    const resultado = await subirFotoCierre(PABELLON, '2026-10-23', foto)

    expect(resultado.ok).toBe(true)
    if (!resultado.ok) return
    expect(resultado.ruta).toMatch(/\.jpg$/)
    const [ruta, contenido, opciones] = storageUpload.mock.calls[0]
    expect(ruta).toBe(resultado.ruta)
    expect(opciones).toEqual({ contentType: 'image/jpeg' })
    expect(await tieneExif(contenido)).toBe(false)
    expect((await dimensiones(contenido)).ancho).toBe(1600)
  })

  it('rechaza un fichero que no es imagen, aunque declare image/jpeg, sin subirlo', async () => {
    const resultado = await subirFotoCierre(PABELLON, '2026-10-23', new File(['no soy una foto'], 'a.jpg', { type: 'image/jpeg' }))

    expect(resultado).toEqual({ ok: false, error: ERROR_FOTO_NO_VALIDA })
    expect(storageUpload).not.toHaveBeenCalled()
  })

  it('un fallo de Storage se devuelve como error', async () => {
    storageUpload.mockResolvedValue({ error: { message: 'fallo de red' } })
    const foto = new File([new Uint8Array(await jpegConExif(800, 600))], 'a.jpg', { type: 'image/jpeg' })

    const resultado = await subirFotoCierre(PABELLON, '2026-10-23', foto)

    expect(resultado.ok).toBe(false)
  })
})
