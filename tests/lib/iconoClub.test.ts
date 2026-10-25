import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import {
  iconoClub,
  LADO_FAVICON,
  LADO_ICONO_APPLE,
  LADO_ICONO_MANIFIESTO,
  LADO_ICONO_MANIFIESTO_PEQUENO,
} from '@/lib/iconoClub'

// Icono del club (feature #672 en la app, #810 en la web pública, #1015 en el manifiesto).
describe('iconoClub', () => {
  it('convierte un escudo no cuadrado en un PNG cuadrado del lado pedido, con fondo transparente', async () => {
    const escudo = await sharp({ create: { width: 400, height: 200, channels: 3, background: '#0F5A2A' } }).jpeg().toBuffer()

    for (const lado of [LADO_FAVICON, LADO_ICONO_APPLE, LADO_ICONO_MANIFIESTO_PEQUENO, LADO_ICONO_MANIFIESTO]) {
      const icono = await iconoClub(escudo, lado)
      const meta = await sharp(icono).metadata()
      expect(meta).toMatchObject({ format: 'png', width: lado, height: lado, hasAlpha: true })
      // La esquina queda fuera del escudo apaisado: transparente.
      const { data } = await sharp(icono).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
      expect(data[3]).toBe(0)
    }
  })

  it('lanza si el contenido no es una imagen', async () => {
    await expect(iconoClub(Buffer.from('no es una imagen'), LADO_FAVICON)).rejects.toThrow()
  })
})
