import { aJpegSinMetadatos, formatoRealDeImagen } from './recodificarImagen'
import { FORMATOS_REALES_FOTO, LADO_MAXIMO_FOTO, TAMANO_MAXIMO_FOTO_MB } from './formatoFotoIncidencia'

// Servidor: toda foto de una incidencia o de la checklist de cierre pasa por
// aquí antes de llegar a Storage (techdebt #906). Se sube lo que devuelve, no
// el archivo recibido: ya sin EXIF (GPS, fecha y modelo del teléfono), sin
// contenido ajeno a la imagen y siempre JPEG, que abren todos los navegadores.

export type FotoProcesada = { contenido: Buffer; tipo: 'image/jpeg'; extension: 'jpg' }

export const ERROR_FOTO_NO_VALIDA = `La foto no es una imagen ${FORMATOS_REALES_FOTO.etiqueta} válida.`

export async function procesarFotoIncidencia(
  foto: Blob
): Promise<{ ok: true; foto: FotoProcesada } | { ok: false; error: string }> {
  if (foto.size === 0) return { ok: false, error: 'La foto está vacía.' }
  if (foto.size > TAMANO_MAXIMO_FOTO_MB * 1024 * 1024) {
    return { ok: false, error: `La foto pesa ${(foto.size / 1024 / 1024).toFixed(2)} MB, supera el máximo de ${TAMANO_MAXIMO_FOTO_MB} MB.` }
  }

  const entrada = Buffer.from(await foto.arrayBuffer())
  const formato = await formatoRealDeImagen(entrada)
  if (!formato || !FORMATOS_REALES_FOTO.formatos.includes(formato)) return { ok: false, error: ERROR_FOTO_NO_VALIDA }

  try {
    return { ok: true, foto: { contenido: await aJpegSinMetadatos(entrada, LADO_MAXIMO_FOTO), tipo: 'image/jpeg', extension: 'jpg' } }
  } catch {
    // Cabecera válida pero datos corruptos: `sharp` falla al decodificar.
    return { ok: false, error: ERROR_FOTO_NO_VALIDA }
  }
}
