// Feature #450: checklist de cierre del pabellón — tipos y reglas puras,
// compartidas por el panel del admin, el modal del entrenador y las Server
// Actions (la única validación que cuenta es la de servidor).

export const MAX_TEXTO_ITEM_CHECKLIST = 120

export type ItemChecklist = {
  id: string
  texto: string
  requiereFoto: boolean
  orden: number
}

/** Lo que el entrenador ha hecho con un elemento: marcado y, si hace falta, la ruta de su foto en Storage. */
export type MarcaChecklist = { marcado: boolean; fotoRuta: string | null }

export function validarTextoItemChecklist(texto: string): { ok: true; valor: string } | { ok: false; error: string } {
  const limpio = texto.trim()
  if (!limpio) return { ok: false, error: 'Escribe el texto del elemento.' }
  if (limpio.length > MAX_TEXTO_ITEM_CHECKLIST) {
    return { ok: false, error: `El texto no puede superar los ${MAX_TEXTO_ITEM_CHECKLIST} caracteres.` }
  }
  return { ok: true, valor: limpio }
}

/**
 * Elementos que aún impiden cerrar: los no marcados y los marcados que piden
 * foto y no la tienen. Sin marcar todos, no se puede dar el cierre por hecho.
 */
export function itemsSinCompletar(items: ItemChecklist[], marcas: Record<string, MarcaChecklist | undefined>): ItemChecklist[] {
  return items.filter((item) => {
    const marca = marcas[item.id]
    if (!marca?.marcado) return true
    return item.requiereFoto && !marca.fotoRuta
  })
}

const PREFIJO_FOTOS_CIERRE = 'cierres'

/** Ruta del objeto en Storage: lleva la hora de la subida (la del servidor) para poder leerla sin otra tabla. */
export function rutaFotoCierre(pabellonId: string, fecha: string, ahoraMs: number, uuid: string, extension: string): string {
  return `${PREFIJO_FOTOS_CIERRE}/${pabellonId}/${fecha}/${ahoraMs}-${uuid}.${extension}`
}

/** Hora de subida codificada en la ruta, o null si la ruta no es de una foto de cierre de ese pabellón y día. */
export function horaSubidaDeRutaFotoCierre(ruta: string, pabellonId: string, fecha: string): Date | null {
  const prefijo = `${PREFIJO_FOTOS_CIERRE}/${pabellonId}/${fecha}/`
  if (!ruta.startsWith(prefijo)) return null
  const coincide = /^(\d{10,15})-[0-9a-f-]{36}\.[a-z0-9]{2,5}$/.exec(ruta.slice(prefijo.length))
  return coincide ? new Date(Number(coincide[1])) : null
}

/** «18/10/2026, 22:41» en la zona del club, para mostrar el timestamp de una foto. */
export function formatearHoraFoto(fecha: Date): string {
  return fecha.toLocaleString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Madrid',
  })
}
