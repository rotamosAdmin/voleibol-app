import { LADO_MAXIMO_FOTO, TAMANO_OBJETIVO_FOTO_KB } from './formatoFotoIncidencia'

type OpcionesReduccion = { ladoMaximo: number; formatoSalida: 'image/png' | 'image/jpeg'; limiteBytes: number }

/**
 * Reduce en el navegador una imagen elegida por la persona hasta `ladoMaximo`
 * y por debajo de `limiteBytes`, para que el envío quepa en el límite de 1 MB
 * de las Server Actions. El servidor la vuelve a validar y codificar
 * (lib/recodificarImagen.ts): esto solo evita mandar 10 MB para nada. Lo
 * comparten las imágenes del club (lib/reducirImagenClub.ts) y las fotos de
 * incidencias y cierres (`reducirFoto`). El resultado sale en `formatoSalida`
 * aunque la entrada fuera otra (un HEIC del iPhone sale como JPEG), y sin
 * EXIF: el lienzo no lo conserva.
 */
export async function reducirImagen(
  archivo: File,
  { ladoMaximo, formatoSalida, limiteBytes }: OpcionesReduccion
): Promise<{ ok: true; imagen: Blob } | { ok: false; error: string }> {
  let mapa: ImageBitmap
  try {
    mapa = await createImageBitmap(archivo)
  } catch {
    return { ok: false, error: 'No se ha podido leer la imagen. Prueba con otro archivo.' }
  }

  let lado = Math.min(ladoMaximo, Math.max(mapa.width, mapa.height))
  let calidad = 0.85

  try {
    for (let intento = 0; intento < 8; intento++) {
      const escala = lado / Math.max(mapa.width, mapa.height)
      const lienzo = document.createElement('canvas')
      lienzo.width = Math.max(1, Math.round(mapa.width * escala))
      lienzo.height = Math.max(1, Math.round(mapa.height * escala))
      const contexto = lienzo.getContext('2d')
      if (!contexto) break
      if (formatoSalida === 'image/jpeg') {
        // JPEG no tiene transparencia: fondo blanco en vez de negro.
        contexto.fillStyle = '#ffffff'
        contexto.fillRect(0, 0, lienzo.width, lienzo.height)
      }
      contexto.drawImage(mapa, 0, 0, lienzo.width, lienzo.height)
      const blob = await new Promise<Blob | null>((resolver) => lienzo.toBlob(resolver, formatoSalida, calidad))
      if (!blob) break
      if (blob.size <= limiteBytes) return { ok: true, imagen: blob }
      // PNG no tiene calidad: solo se puede reducir el lado.
      if (formatoSalida === 'image/jpeg' && calidad > 0.6) calidad -= 0.1
      else lado = Math.round(lado * 0.8)
    }
  } finally {
    mapa.close()
  }
  return { ok: false, error: 'No se ha podido reducir la imagen lo suficiente. Prueba con otra más sencilla.' }
}

/**
 * Foto de una incidencia o de la checklist de cierre (techdebt #906): una
 * foto normal de móvil (3–5 MB) sale en JPEG de como mucho 1600 px y
 * TAMANO_OBJETIVO_FOTO_KB, y se envía sin que la persona la reduzca a mano.
 * Devuelve ya un `File` listo para el FormData o la Server Action.
 */
export async function reducirFoto(archivo: File): Promise<{ ok: true; foto: File } | { ok: false; error: string }> {
  const resultado = await reducirImagen(archivo, {
    ladoMaximo: LADO_MAXIMO_FOTO,
    formatoSalida: 'image/jpeg',
    limiteBytes: TAMANO_OBJETIVO_FOTO_KB * 1024,
  })
  if (!resultado.ok) return resultado
  return { ok: true, foto: new File([resultado.imagen], 'foto.jpg', { type: 'image/jpeg' }) }
}
