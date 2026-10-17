// Imágenes del club editables en Ajustes › Identidad (feature #672): el
// escudo y la imagen de la pantalla de login. Lo comparten el formulario
// (aviso inmediato y reducción en el navegador) y la Server Action
// guardarIdentidadClub(), que vuelve a validar tipo, tamaño y contenido real
// (lib/imagenesClub.ts, con `sharp`). Fuera de lib/imagenesClub.ts, que usa
// la service role y no puede acabar en el bundle del navegador.

export type TipoImagenClub = 'escudo' | 'login'

/**
 * Toda imagen que la app guarda en el bucket `club`: las de Identidad y el
 * logotipo de cada patrocinador (feature #812, Ajustes › Patrocinadores) y
 * el de cada liga (feature #828, Torneos y Ligas).
 */
export type TipoImagenAlmacenada = TipoImagenClub | 'patrocinador' | 'liga' | 'pabellon'

export const FORMATOS_IMAGEN_CLUB = ['image/png', 'image/jpeg', 'image/webp']
export const FORMATOS_IMAGEN_CLUB_ETIQUETA = 'PNG, JPG o WEBP'

// Tamaño máximo del archivo que elige el admin. El navegador lo reduce
// antes de enviarlo (`ladoMaximo`), así que lo que llega a la Server Action
// cabe de sobra en su límite de 1 MB (`serverActions.bodySizeLimit`, ver
// lib/formatoFotoIncidencia.ts) — con las dos imágenes en el mismo envío.
export const TAMANO_MAXIMO_ORIGINAL_MB = 10

// Lo que admite el servidor por imagen, ya reducida. Las dos juntas (más los
// datos del formulario) deben quedar bajo 1 MB.
export const TAMANO_MAXIMO_REDUCIDA_KB = 450

export const CONFIGURACION_IMAGEN: Record<
  TipoImagenAlmacenada,
  { etiqueta: string; ladoMaximo: number; formatoSalida: 'image/png' | 'image/jpeg'; recomendacion: string }
> = {
  // PNG: conserva la transparencia del escudo (círculo blanco de la
  // cabecera, favicon).
  escudo: { etiqueta: 'Escudo del club', ladoMaximo: 512, formatoSalida: 'image/png', recomendacion: 'Recomendado 512 × 512 px' },
  login: { etiqueta: 'Imagen login', ladoMaximo: 1600, formatoSalida: 'image/jpeg', recomendacion: 'Recomendado 1600 × 1200 px' },
  // PNG por la transparencia: el logotipo se pinta sobre fondos distintos
  // (login, cabecera, footer).
  patrocinador: { etiqueta: 'Logotipo', ladoMaximo: 512, formatoSalida: 'image/png', recomendacion: 'Recomendado 512 × 512 px, fondo transparente' },
  // Feature #828: logotipo de una liga del club (Torneos y Ligas), como el del patrocinador.
  liga: { etiqueta: 'Logotipo de la liga', ladoMaximo: 512, formatoSalida: 'image/png', recomendacion: 'Recomendado 512 × 512 px, fondo transparente' },
  // Feature #843: foto de un pabellón (Pabellones y canchas) — JPEG, es una fotografía sin transparencia.
  pabellon: { etiqueta: 'Imagen del pabellón', ladoMaximo: 1200, formatoSalida: 'image/jpeg', recomendacion: 'Recomendado 1200 × 800 px' },
}

/** Motivo por el que el archivo elegido no se admite, o null si es válido. */
export function motivoImagenNoValida(archivo: { type: string; size: number }): string | null {
  if (!FORMATOS_IMAGEN_CLUB.includes(archivo.type)) {
    return `Formato no admitido (${archivo.type || 'desconocido'}). Usa ${FORMATOS_IMAGEN_CLUB_ETIQUETA}.`
  }
  if (archivo.size > TAMANO_MAXIMO_ORIGINAL_MB * 1024 * 1024) {
    return `El archivo pesa ${(archivo.size / 1024 / 1024).toFixed(2)} MB, supera el máximo de ${TAMANO_MAXIMO_ORIGINAL_MB} MB.`
  }
  return null
}
