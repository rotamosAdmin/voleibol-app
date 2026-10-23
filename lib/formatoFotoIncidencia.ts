// Formatos y tamaños de la foto de una incidencia o de la checklist de cierre:
// los comparten el formulario (components/ui/IncidentForm.tsx,
// components/pabellones/ChecklistCierreModal.tsx: aviso inmediato y reducción
// en el navegador, lib/reducirImagen.ts) y el servidor, que vuelve a
// comprobarlo y recodifica la foto (lib/fotoIncidenciaSubida.ts, la única
// validación que cuenta, porque el cliente puede llamar a la acción saltándose
// el formulario — bugfix #652). Fuera de lib/fotoIncidenciaSubida.ts, que usa
// `sharp` y no puede acabar en el bundle del navegador.

// Lo que elige el usuario con el móvil, antes de reducirlo en el navegador.
export const TAMANO_MAXIMO_ORIGINAL_FOTO_MB = 15

// Next.js limita el cuerpo de una Server Action a 1 MB por defecto
// (`serverActions.bodySizeLimit`): lo que llega al servidor, ya reducido, debe
// caber. El navegador apunta a TAMANO_OBJETIVO_FOTO_KB para dejar margen al
// resto del envío.
export const TAMANO_MAXIMO_FOTO_MB = 1
export const TAMANO_OBJETIVO_FOTO_KB = 700

export const LADO_MAXIMO_FOTO = 1600

// Lo que se acepta al elegir el archivo. El HEIC del iPhone lo decodifica
// Safari al reducirlo; en un navegador que no lo lee, la reducción falla con
// un aviso claro (ver lib/reducirImagen.ts).
export const FORMATOS_FOTO_ADMITIDOS = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
export const FORMATOS_FOTO_ETIQUETA = 'JPG, PNG, WEBP o HEIC'

// Lo que llega al servidor, ya reducido, y se comprueba en el contenido real.
export const FORMATOS_REALES_FOTO = { formatos: ['jpeg', 'png', 'webp'], etiqueta: 'JPG, PNG o WEBP' }

/** Motivo por el que el archivo elegido no se admite, o null si es válido. */
export function motivoFotoNoValida(foto: { type: string; size: number }): string | null {
  if (!FORMATOS_FOTO_ADMITIDOS.includes(foto.type)) {
    return `Formato no admitido (${foto.type || 'desconocido'}). Usa ${FORMATOS_FOTO_ETIQUETA}.`
  }
  if (foto.size > TAMANO_MAXIMO_ORIGINAL_FOTO_MB * 1024 * 1024) {
    return `El archivo pesa ${(foto.size / 1024 / 1024).toFixed(2)} MB, supera el máximo de ${TAMANO_MAXIMO_ORIGINAL_FOTO_MB} MB.`
  }
  return null
}
