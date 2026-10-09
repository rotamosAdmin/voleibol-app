// Nombre de una persona en tres partes (feature #144): nombre de pila y
// primer apellido obligatorios, segundo apellido opcional. `personas.nombre`
// es la columna generada con el nombre completo — se lee, nunca se escribe.
// Sin dependencias de Node: importable también desde componentes cliente.

export type NombrePersona = {
  nombrePila: string
  primerApellido: string
  segundoApellido: string | null
}

export type CamposNombrePersona = {
  nombre?: unknown
  primerApellido?: unknown
  segundoApellido?: unknown
}

export const ERROR_NOMBRE_OBLIGATORIO = 'El nombre es obligatorio'
export const ERROR_PRIMER_APELLIDO_OBLIGATORIO = 'El primer apellido es obligatorio'

/** Recorta y deja un solo espacio entre palabras. */
function limpiar(valor: unknown): string {
  return typeof valor === 'string' ? valor.trim().replace(/\s+/g, ' ') : ''
}

export function validarNombrePersona(
  campos: CamposNombrePersona
): { error: string; nombre: null } | { error: null; nombre: NombrePersona } {
  const nombrePila = limpiar(campos.nombre)
  const primerApellido = limpiar(campos.primerApellido)
  if (!nombrePila) return { error: ERROR_NOMBRE_OBLIGATORIO, nombre: null }
  if (!primerApellido) return { error: ERROR_PRIMER_APELLIDO_OBLIGATORIO, nombre: null }
  return { error: null, nombre: { nombrePila, primerApellido, segundoApellido: limpiar(campos.segundoApellido) || null } }
}

/** Igual que la columna generada `personas.nombre`. */
export function nombreCompleto(nombre: NombrePersona): string {
  return [nombre.nombrePila, nombre.primerApellido, nombre.segundoApellido].filter(Boolean).join(' ')
}
