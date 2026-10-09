/**
 * Las dos líneas del nombre del club en AppHeader/AuthLayout: la genérica,
 * pequeña ("Club Voleibol"), y la propia, grande ("Collado Villalba").
 * Desde la feature #672 la línea grande es el nombre corto que el admin
 * guarda en Ajustes › Identidad, y la pequeña lo que lo precede en el nombre
 * oficial — sustituye a la heurística de la issue #241 (las 2 primeras
 * palabras), que no servía para cualquier club. Si el nombre oficial no
 * termina en el nombre corto, no hay línea genérica.
 */
export function partirNombreClub(nombre: string, nombreCorto: string): { generico: string; propio: string } {
  const oficial = nombre.trim().replace(/\s+/g, ' ')
  const propio = nombreCorto.trim().replace(/\s+/g, ' ') || oficial
  const terminaEnCorto = oficial.length > propio.length && oficial.toLowerCase().endsWith(` ${propio.toLowerCase()}`)
  return {
    generico: terminaEnCorto ? oficial.slice(0, oficial.length - propio.length).trim() : '',
    propio,
  }
}
