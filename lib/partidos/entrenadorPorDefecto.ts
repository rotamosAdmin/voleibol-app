type EquipoConPrincipal = { id: string; entrenadorPrincipalId: string | null }

/** Entrenador principal del equipo `equipoId` ('' si no tiene o no existe) — valor por defecto del campo "Entrenador" de un partido (feature #587). */
export function principalDelEquipo(equipos: EquipoConPrincipal[], equipoId: string): string {
  return equipos.find((e) => e.id === equipoId)?.entrenadorPrincipalId ?? ''
}

/**
 * Entrenador que debe quedar seleccionado al cambiar el equipo de un
 * partido en el formulario: si el actual era el principal del equipo
 * anterior (o ninguno), pasa al principal del nuevo; si el admin había
 * elegido a otro a mano, se respeta.
 */
export function entrenadorTrasCambiarEquipo(
  equipos: EquipoConPrincipal[],
  equipoAnteriorId: string,
  equipoNuevoId: string,
  entrenadorActual: string
): string {
  if (entrenadorActual && entrenadorActual !== principalDelEquipo(equipos, equipoAnteriorId)) return entrenadorActual
  return principalDelEquipo(equipos, equipoNuevoId)
}
