import sharp from 'sharp'

// Procesado común de toda imagen que sube un usuario (imágenes del club,
// lib/imagenesClub.ts; fotos de incidencias y cierres, lib/fotoIncidenciaSubida.ts):
// el contenido real lo decide `sharp`, nunca el `type` que declara el cliente.

// Tope de píxeles a decodificar: una foto de móvil son 12–50 MP; algo mayor es
// una «bomba de descompresión» (un PNG diminuto que ocupa GB al abrirse).
const PIXELES_MAXIMOS = 100_000_000

/**
 * Abre una imagen con `sharp` y el tope de píxeles: toda llamada a `sharp` de
 * la app pasa por aquí (techdebt #1043), también las de escudos e iconos.
 */
export function abrirImagen(entrada: Buffer): ReturnType<typeof sharp> {
  return sharp(entrada, { limitInputPixels: PIXELES_MAXIMOS })
}

/** Formato real del contenido (`png`, `jpeg`, `webp`…), o `undefined` si `sharp` no lo reconoce como imagen. */
export async function formatoRealDeImagen(entrada: Buffer): Promise<string | undefined> {
  try {
    return (await abrirImagen(entrada).metadata()).format
  } catch {
    return undefined
  }
}

/**
 * JPEG sin metadatos (`sharp` no copia EXIF, GPS ni perfil si no se le pide),
 * con la orientación del EXIF ya aplicada y como mucho de `ladoMaximo` px de
 * lado mayor. La transparencia se aplana sobre blanco.
 */
export async function aJpegSinMetadatos(entrada: Buffer, ladoMaximo: number): Promise<Buffer> {
  return abrirImagen(entrada)
    .rotate()
    .resize(ladoMaximo, ladoMaximo, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer()
}
