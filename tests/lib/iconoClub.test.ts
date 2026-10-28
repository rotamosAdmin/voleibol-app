import { beforeEach, describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'
import {
  iconoClub,
  iconoClubGuardado,
  olvidarIconosGuardados,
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

// Techdebt #1039: la ruta es pública; el escudo no se lee ni pasa por sharp en cada petición.
describe('iconoClubGuardado', () => {
  beforeEach(() => olvidarIconosGuardados())

  async function escudo(): Promise<Buffer> {
    return sharp({ create: { width: 40, height: 40, channels: 3, background: '#0F5A2A' } }).png().toBuffer()
  }

  it('lee el escudo una sola vez por URL y lado, también con peticiones simultáneas', async () => {
    const png = await escudo()
    const leer = vi.fn().mockResolvedValue(png)

    const [a, b] = await Promise.all([
      iconoClubGuardado('https://x/escudo-1.png', LADO_FAVICON, leer),
      iconoClubGuardado('https://x/escudo-1.png', LADO_FAVICON, leer),
    ])
    const c = await iconoClubGuardado('https://x/escudo-1.png', LADO_FAVICON, leer)

    expect(leer).toHaveBeenCalledTimes(1)
    expect(b).toBe(a)
    expect(c).toBe(a)
    expect((await sharp(a!).metadata()).width).toBe(LADO_FAVICON)
  })

  it('otro lado u otro escudo es otro icono', async () => {
    const leer = vi.fn().mockResolvedValue(await escudo())

    await iconoClubGuardado('https://x/escudo-1.png', LADO_FAVICON, leer)
    await iconoClubGuardado('https://x/escudo-1.png', LADO_ICONO_APPLE, leer)
    await iconoClubGuardado('https://x/escudo-2.png', LADO_FAVICON, leer)

    expect(leer).toHaveBeenCalledTimes(3)
  })

  it('un escudo que no se puede leer no se guarda: la siguiente petición lo vuelve a intentar', async () => {
    const leer = vi.fn().mockResolvedValueOnce(null).mockResolvedValue(await escudo())

    expect(await iconoClubGuardado('https://x/escudo-1.png', LADO_FAVICON, leer)).toBeNull()
    expect(await iconoClubGuardado('https://x/escudo-1.png', LADO_FAVICON, leer)).not.toBeNull()
    expect(leer).toHaveBeenCalledTimes(2)
  })

  it('un fallo al leer o al generar no se guarda', async () => {
    const leer = vi.fn().mockRejectedValueOnce(new Error('Storage caído')).mockResolvedValue(Buffer.from('no es una imagen'))

    await expect(iconoClubGuardado('https://x/escudo-1.png', LADO_FAVICON, leer)).rejects.toThrow('Storage caído')
    await expect(iconoClubGuardado('https://x/escudo-1.png', LADO_FAVICON, leer)).rejects.toThrow()
    expect(leer).toHaveBeenCalledTimes(2)
  })

  it('guarda un número acotado de iconos', async () => {
    const leer = vi.fn().mockResolvedValue(await escudo())

    for (let i = 0; i < 20; i++) await iconoClubGuardado(`https://x/escudo-${i}.png`, LADO_FAVICON, leer)
    leer.mockClear()
    await iconoClubGuardado('https://x/escudo-19.png', LADO_FAVICON, leer)
    await iconoClubGuardado('https://x/escudo-0.png', LADO_FAVICON, leer)

    // El último sigue guardado; el primero salió.
    expect(leer).toHaveBeenCalledTimes(1)
  })
})
