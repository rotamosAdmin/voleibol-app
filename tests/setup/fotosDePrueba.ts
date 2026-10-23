import sharp from 'sharp'

// Fotos reales para los tests de las subidas de fotos (techdebt #906): el
// servidor decide por el contenido, así que un `new File(['x'])` ya no vale.

/** JPEG de móvil: con EXIF (marca, modelo y coordenadas GPS) y de `ancho` × `alto` px. */
export async function jpegConExif(ancho = 3000, alto = 2000): Promise<Buffer> {
  return sharp({ create: { width: ancho, height: alto, channels: 3, background: '#336699' } })
    .withExif({
      IFD0: { Make: 'Telefono', Model: 'X1' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '40/1 30/1 0/1', GPSLongitudeRef: 'W', GPSLongitude: '4/1 0/1 0/1' },
    })
    .jpeg()
    .toBuffer()
}

export async function pngDePrueba(): Promise<Buffer> {
  return sharp({ create: { width: 200, height: 100, channels: 4, background: '#33669980' } }).png().toBuffer()
}

/** ¿Lleva el contenido algún bloque EXIF? */
export async function tieneExif(contenido: Buffer): Promise<boolean> {
  return !!(await sharp(contenido).metadata()).exif
}

export async function dimensiones(contenido: Buffer): Promise<{ ancho: number; alto: number; formato: string | undefined }> {
  const { width, height, format } = await sharp(contenido).metadata()
  return { ancho: width ?? 0, alto: height ?? 0, formato: format }
}
