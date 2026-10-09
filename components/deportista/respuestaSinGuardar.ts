/**
 * Bugfix #686: cerrar el detalle de un próximo entrenamiento o partido
 * (clic fuera o Escape) con una respuesta "¿Asistirás?" distinta de la
 * guardada pide confirmación, en vez de perderla sin avisar. Compartido por
 * `DetalleProximoEntrenamientoModal` y `DetalleProximoPartidoModal`.
 */
export const MENSAJE_CAMBIOS_SIN_GUARDAR = 'No has guardado tu respuesta. ¿Quieres salir sin guardar?'

export function hayRespuestaSinGuardar(
  estado: 'confirmado' | 'rechazado' | null,
  motivo: string,
  respuestaActual: { estado: 'confirmado' | 'rechazado'; motivo: string | null } | null,
): boolean {
  return estado !== (respuestaActual?.estado ?? null) || motivo !== (respuestaActual?.motivo ?? '')
}
