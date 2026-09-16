/**
 * Nombre agregado de una unidad familiar para el listado y la ficha (issue
 * #303, F-005.4): "Familia <apellido(s) de los tutores>", p. ej. "Familia
 * García López" para dos tutores o "Familia García" para uno solo. No hay
 * ninguna columna de apellido en `personas` (`nombre` es texto libre), así
 * que el apellido se aproxima con la última palabra del nombre completo de
 * cada tutor — la misma limitación que ya acepta el mockup F054.
 */
export function apellidoDeTutor(nombreCompleto: string): string {
  const partes = nombreCompleto.trim().split(/\s+/)
  return partes[partes.length - 1] ?? nombreCompleto
}

export function nombreAgregadoFamilia(nombresTutores: string[]): string {
  if (nombresTutores.length === 0) return 'Familia sin tutores'
  const apellidos = nombresTutores.slice(0, 2).map(apellidoDeTutor)
  return `Familia ${apellidos.join(' ')}`
}
