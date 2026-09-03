/**
 * Rol de un entrenador respecto a un equipo, para mostrar en los
 * cuadrantes (admin y entrenador) junto al nombre de quien lleva cada
 * entrenamiento — mismo criterio de tres roles que ya usa
 * app/entrenador/page.tsx para "Tus entrenamientos de hoy" (issue #71:
 * antes los cuadrantes mostraban siempre el entrenador principal DEL
 * EQUIPO, nunca el entrenador real de ese horario/sesión en concreto).
 */
export function rolEntrenadorEquipo(
  entrenadorId: string | null | undefined,
  equipo: { entrenador_principal_id: string | null; entrenador_secundario_id: string | null }
): 'Entrenador principal' | 'Segundo entrenador' | 'Entrenador temporal' | 'Sin asignar' {
  if (!entrenadorId) return 'Sin asignar'
  if (entrenadorId === equipo.entrenador_principal_id) return 'Entrenador principal'
  if (entrenadorId === equipo.entrenador_secundario_id) return 'Segundo entrenador'
  return 'Entrenador temporal'
}
