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

/**
 * Aviso cuando el nombre oficial no termina en el nombre corto (issue
 * #725): la cabecera y el login muestran entonces solo el nombre corto, sin
 * línea pequeña — fácil de no ver al cambiar solo uno de los dos (p. ej. un
 * club nuevo con el nombre corto del anterior). `null` si encajan, si falta
 * alguno o si son el mismo (nombre corto = nombre entero, a propósito).
 * Solo avisa: un club puede querer un nombre corto que no sea el final del
 * oficial.
 */
export function avisoNombreCortoNoEncaja(nombre: string | null, nombreCorto: string | null): string | null {
  const oficial = (nombre ?? '').trim().replace(/\s+/g, ' ')
  const corto = (nombreCorto ?? '').trim().replace(/\s+/g, ' ')
  if (!oficial || !corto || oficial.toLowerCase() === corto.toLowerCase()) return null
  if (partirNombreClub(oficial, corto).generico !== '') return null
  return `La cabecera mostrará solo «${corto}», sin la línea pequeña, porque el nombre oficial no termina en el nombre corto. Si no es lo que quieres, cambia el nombre corto por el final del nombre oficial.`
}
