import sharp from 'sharp'

/**
 * Lados del icono del club: favicon (32), icono de Apple (180) y los dos del
 * manifiesto de la aplicación instalable (192 y 512, feature #1015).
 */
export const LADO_FAVICON = 32
export const LADO_ICONO_APPLE = 180
export const LADO_ICONO_MANIFIESTO_PEQUENO = 192
export const LADO_ICONO_MANIFIESTO = 512

/**
 * Escudo del club como icono cuadrado PNG de `lado` px con fondo
 * transparente (feature #672). Compartido por el favicon de la app
 * (`app/api/club/icono`) y el de la web pública, que genera
 * `scripts/web-publica/generarDatos.ts` (feature #810). Lanza si `sharp` no
 * reconoce la imagen.
 */
export async function iconoClub(escudo: Buffer, lado: number): Promise<Buffer> {
  return sharp(escudo)
    .resize(lado, lado, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer()
}
