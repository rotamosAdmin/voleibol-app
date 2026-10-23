import { CONFIGURACION_IMAGEN, TAMANO_MAXIMO_REDUCIDA_KB, type TipoImagenAlmacenada } from './formatoImagenClub'
import { reducirImagen } from './reducirImagen'

/**
 * Reduce en el navegador la imagen que elige el admin (Ajustes › Identidad,
 * feature #672, y el resto de imágenes del club) hasta el lado máximo de su
 * tipo y por debajo de `TAMANO_MAXIMO_REDUCIDA_KB`. El servidor la vuelve a
 * validar y codificar (lib/imagenesClub.ts).
 */
export async function reducirImagenClub(
  archivo: File,
  tipo: TipoImagenAlmacenada
): Promise<{ ok: true; imagen: Blob } | { ok: false; error: string }> {
  const { ladoMaximo, formatoSalida } = CONFIGURACION_IMAGEN[tipo]
  return reducirImagen(archivo, { ladoMaximo, formatoSalida, limiteBytes: TAMANO_MAXIMO_REDUCIDA_KB * 1024 })
}
