/**
 * Nombre agregado de una unidad familiar para el listado y la ficha (issue
 * #303, F-005.4): "Familia <primer apellido de los tutores>", p. ej.
 * "Familia García López" para dos tutores o "Familia García" para uno solo.
 * Desde la feature #144 recibe el `primer_apellido` de cada tutor (antes se
 * aproximaba con la última palabra del nombre completo, que no existía
 * por separado).
 */
export function nombreAgregadoFamilia(primerosApellidos: string[]): string {
  const apellidos = primerosApellidos.map((a) => a.trim()).filter(Boolean)
  if (apellidos.length === 0) return 'Familia sin tutores'
  return `Familia ${apellidos.slice(0, 2).join(' ')}`
}
