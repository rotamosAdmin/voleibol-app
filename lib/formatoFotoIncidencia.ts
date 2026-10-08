// Formatos y tamaño admitidos para la foto de una incidencia: los comparten
// el formulario (components/ui/IncidentForm.tsx, aviso inmediato) y la
// Server Action crearIncidencia() (bugfix #652 — la única validación que
// cuenta, porque el cliente puede llamar a la acción saltándose el
// formulario). Fuera de lib/fotoIncidencia.ts, que usa la service role y no
// puede acabar en el bundle del navegador.

// Next.js limita el cuerpo de una Server Action a 1 MB por defecto
// (`serverActions.bodySizeLimit`), así que una foto mayor ni siquiera
// llegaría a la acción.
export const TAMANO_MAXIMO_FOTO_MB = 1

// Lista cerrada: la extensión del objeto en Storage sale de aquí, nunca del
// nombre del fichero que manda el cliente.
const EXTENSION_POR_FORMATO: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
}

export const FORMATOS_FOTO_ADMITIDOS = Object.keys(EXTENSION_POR_FORMATO)
export const FORMATOS_FOTO_ETIQUETA = 'JPG, PNG, WEBP o HEIC'

/** Motivo por el que la foto no se admite, o null si es válida. */
export function motivoFotoNoValida(foto: { type: string; size: number }): string | null {
  if (!FORMATOS_FOTO_ADMITIDOS.includes(foto.type)) {
    return `Formato no admitido (${foto.type || 'desconocido'}). Usa ${FORMATOS_FOTO_ETIQUETA}.`
  }
  if (foto.size > TAMANO_MAXIMO_FOTO_MB * 1024 * 1024) {
    return `El archivo pesa ${(foto.size / 1024 / 1024).toFixed(2)} MB, supera el máximo de ${TAMANO_MAXIMO_FOTO_MB} MB.`
  }
  return null
}

/** Extensión del objeto en Storage para un formato ya validado. */
export function extensionFotoIncidencia(tipo: string): string {
  return EXTENSION_POR_FORMATO[tipo]
}
