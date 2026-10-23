// Rango del dorsal de `equipo_deportistas.dorsal_camiseta`: el mismo que su
// CHECK en la base. Lo comparten el formulario, las Server Actions y la
// importación CSV.
export const DORSAL_MINIMO = 0
export const DORSAL_MAXIMO = 99

/** Mensaje de error, o `null` si el dorsal es válido (sin dorsal también lo es). */
export function errorDorsal(dorsal: number | null): string | null {
  if (dorsal === null) return null
  if (!Number.isInteger(dorsal) || dorsal < DORSAL_MINIMO || dorsal > DORSAL_MAXIMO) {
    return `El dorsal debe ser un número entero entre ${DORSAL_MINIMO} y ${DORSAL_MAXIMO}.`
  }
  return null
}
