/**
 * Divide el nombre completo del club (tabla `clubes`, issue #240) en la
 * línea genérica ("Club Voleibol") y el nombre propio ("Collado Villalba")
 * que pintan AppHeader/AuthLayout en dos líneas separadas. Simplificación de
 * Fase 0 (issue #241): asume que las 2 primeras palabras son el genérico
 * institucional y el resto es el nombre propio — reproduce exactamente el
 * resultado visible de hoy. Si un futuro club (épica #239) no encaja en ese
 * patrón, este es el único sitio a revisar (ver docs/TODO.md).
 */
export function partirNombreClub(nombre: string): { generico: string; propio: string } {
  const palabras = nombre.trim().split(/\s+/).filter(Boolean)
  if (palabras.length <= 2) return { generico: '', propio: nombre.trim() }
  return { generico: palabras.slice(0, 2).join(' '), propio: palabras.slice(2).join(' ') }
}
