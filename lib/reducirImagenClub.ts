import { CONFIGURACION_IMAGEN, TAMANO_MAXIMO_REDUCIDA_KB, type TipoImagenAlmacenada } from './formatoImagenClub'

/**
 * Reduce en el navegador la imagen que elige el admin en Ajustes ›
 * Identidad (feature #672) hasta el lado máximo de su tipo y por debajo de
 * `TAMANO_MAXIMO_REDUCIDA_KB`, para que el envío quepa en el límite de 1 MB
 * de las Server Actions. El servidor la vuelve a validar y codificar
 * (lib/imagenesClub.ts): esto solo evita mandar 10 MB para nada.
 */
export async function reducirImagenClub(
  archivo: File,
  tipo: TipoImagenAlmacenada
): Promise<{ ok: true; imagen: Blob } | { ok: false; error: string }> {
  let mapa: ImageBitmap
  try {
    mapa = await createImageBitmap(archivo)
  } catch {
    return { ok: false, error: 'No se ha podido leer la imagen. Prueba con otro archivo.' }
  }

  const { ladoMaximo, formatoSalida } = CONFIGURACION_IMAGEN[tipo]
  const limite = TAMANO_MAXIMO_REDUCIDA_KB * 1024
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
      if (blob.size <= limite) return { ok: true, imagen: blob }
      // PNG no tiene calidad: solo se puede reducir el lado.
      if (formatoSalida === 'image/jpeg' && calidad > 0.6) calidad -= 0.1
      else lado = Math.round(lado * 0.8)
    }
  } finally {
    mapa.close()
  }
  return { ok: false, error: 'No se ha podido reducir la imagen lo suficiente. Prueba con otra más sencilla.' }
}
