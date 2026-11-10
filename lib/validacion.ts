/**
 * Validaciones de entrada compartidas por Server Actions, rutas y páginas.
 * Una sola copia de cada una: no se reescriben expresiones regulares de UUID
 * ni comprobaciones de enteros en cada fichero (techdebt #894).
 */

export const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** `true` si `valor` es un string con forma de UUID (acepta `unknown`: viene del cliente). */
export function esUuid(valor: unknown): valor is string {
  return typeof valor === 'string' && RE_UUID.test(valor)
}

/**
 * `true` si `valor` es un id numérico de un organizador externo guardado como
 * texto (1 a 20 dígitos, como `competiciones.equipo_externo`, feature #1063).
 */
export function esIdExternoNumerico(valor: unknown): valor is string {
  return typeof valor === 'string' && /^\d{1,20}$/.test(valor)
}

/** `true` si `valor` es un número entero seguro mayor o igual que 0. */
export function enteroNoNegativo(valor: unknown): valor is number {
  return typeof valor === 'number' && Number.isSafeInteger(valor) && valor >= 0
}
