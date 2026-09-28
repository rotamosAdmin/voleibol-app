/**
 * "20-25 / 25-17 / 18-25 / 25-23 / 12-15" — desglose de puntos por set de un
 * partido jugado (issue #488), siempre en perspectiva "favor/contra" del
 * equipo propio (mismo orden que `PartidoCalendarioDeportista.detalleSets`).
 * `null` sin desglose disponible (partido manual, o sincronizado desde un
 * proveedor que no lo distingue).
 */
export function formatearDetalleSets(detalleSets: { favor: number; contra: number }[] | null): string | null {
  if (!detalleSets || detalleSets.length === 0) return null
  return detalleSets.map((set) => `${set.favor}-${set.contra}`).join(' / ')
}
