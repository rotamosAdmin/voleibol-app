/**
 * Feature #799: localizar a un equipo rival en la clasificación de una
 * competición. Solo la fila de nuestro equipo lleva `equipo_id`
 * (`CompetitionService`); las del resto se reconocen por nombre o, si el
 * nombre no coincide (abreviaturas, sufijos), por el id de club del
 * organizador — solo si ese club tiene un único equipo en la
 * clasificación, porque un club puede inscribir varios en el mismo grupo.
 * Una sola regla para la posición con la que llega cada equipo al partido,
 * el análisis del rival y el asterisco de resultados manuales.
 */

type FilaBuscable = { equipoNombre: string; clubIdExterno: string | null }

/** Nombre comparable: sin tildes, mayúsculas ni espacios de más. */
export function normalizarNombreEquipo(nombre: string): string {
  return nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function buscarFilaEquipo<T extends FilaBuscable>(filas: T[], nombre: string, clubIdExterno: string | null): T | null {
  const buscado = normalizarNombreEquipo(nombre)
  const porNombre = filas.find((f) => normalizarNombreEquipo(f.equipoNombre) === buscado)
  if (porNombre) return porNombre
  if (!clubIdExterno) return null
  const delClub = filas.filter((f) => f.clubIdExterno === clubIdExterno)
  return delClub.length === 1 ? delClub[0] : null
}

/**
 * Dos partidos de nuestro equipo son contra el mismo rival: mismo nombre o,
 * si no, mismo club cuando ese club tiene un solo equipo en la
 * clasificación (o no hay clasificación con la que comprobarlo).
 */
export function mismoRival(
  a: { rival: string; rivalClubIdExterno: string | null },
  b: { rival: string; rivalClubIdExterno: string | null },
  filas: FilaBuscable[]
): boolean {
  if (normalizarNombreEquipo(a.rival) === normalizarNombreEquipo(b.rival)) return true
  if (!a.rivalClubIdExterno || a.rivalClubIdExterno !== b.rivalClubIdExterno) return false
  return filas.filter((f) => f.clubIdExterno === a.rivalClubIdExterno).length <= 1
}

/** Ya se ha disputado al menos una jornada: algún equipo tiene partidos jugados. */
export function hayJornadasDisputadas(filas: { partidosJugados: number | null }[]): boolean {
  return filas.some((f) => (f.partidosJugados ?? 0) > 0)
}

/**
 * Marca las filas a las que les falta sumar un resultado manual
 * (`partidos.resultado_manual`): la de nuestro equipo (`equipoId`) y la de
 * cada rival de esos partidos. La clasificación es la oficial del
 * organizador, que todavía no los incluye.
 */
export function marcarResultadosManuales<T extends FilaBuscable & { equipoId: string | null }>(
  filas: T[],
  partidosManuales: { rival: string; rivalClubIdExterno: string | null }[]
): (T & { faltaResultadoManual: boolean })[] {
  const marcadas = new Set<T>()
  if (partidosManuales.length > 0) {
    for (const fila of filas) if (fila.equipoId) marcadas.add(fila)
    for (const partido of partidosManuales) {
      const fila = buscarFilaEquipo(filas, partido.rival, partido.rivalClubIdExterno)
      if (fila) marcadas.add(fila)
    }
  }
  return filas.map((f) => ({ ...f, faltaResultadoManual: marcadas.has(f) }))
}
