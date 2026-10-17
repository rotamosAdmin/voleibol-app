// Feature #843: tipo de instalación y descripción de un pabellón. Los
// valores y el límite coinciden con los CHECK de la tabla (`pabellones_tipo_valido`,
// `pabellones_descripcion_longitud`); lo comparten el formulario y las
// Server Actions, que vuelven a validarlos.

export const TIPOS_PABELLON = [
  { value: 'pabellon', label: 'Pabellón' },
  { value: 'exterior', label: 'Exterior' },
] as const

export type TipoPabellon = (typeof TIPOS_PABELLON)[number]['value']

export const MAX_DESCRIPCION_PABELLON = 500

export function esTipoPabellon(valor: unknown): valor is TipoPabellon {
  return TIPOS_PABELLON.some((t) => t.value === valor)
}

export function etiquetaTipoPabellon(tipo: TipoPabellon): string {
  return TIPOS_PABELLON.find((t) => t.value === tipo)?.label ?? tipo
}

/** Descripción limpia (o null si queda vacía) o el motivo por el que no vale. */
export function validarDescripcionPabellon(descripcion: string | null | undefined): { ok: true; valor: string | null } | { ok: false; error: string } {
  const limpia = (descripcion ?? '').trim()
  if (limpia.length > MAX_DESCRIPCION_PABELLON) {
    return { ok: false, error: `La descripción no puede superar los ${MAX_DESCRIPCION_PABELLON} caracteres.` }
  }
  return { ok: true, valor: limpia || null }
}

export const ERROR_NOMBRE_PABELLON = 'El nombre no puede quedar vacío.'

/** Feature #844: nombre limpio o el motivo por el que no vale (lo comparten el panel y las Server Actions). */
export function validarNombrePabellon(nombre: string | null | undefined): { ok: true; valor: string } | { ok: false; error: string } {
  const limpio = (nombre ?? '').trim()
  return limpio ? { ok: true, valor: limpio } : { ok: false, error: ERROR_NOMBRE_PABELLON }
}
