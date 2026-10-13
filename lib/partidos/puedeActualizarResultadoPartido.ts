/**
 * Issue #620: un partido ofrece "Actualizar resultado" solo si ya ha
 * empezado, no está finalizado ni cancelado y su competición es
 * sincronizable (`resultadoSincronizable`: origen sincronizado, proveedor
 * activo, no `manual`, sin fecha de fin pasada — feature #764) — misma condición que vuelve a comprobar
 * `actualizarResultadoPartidoAction` en servidor. Extraída de
 * `BloqueHoyEnElClub` para compartirla con la pantalla de Partidos de
 * Administración (feature #632), donde también vale para partidos de días
 * anteriores que siguen sin resultado.
 */
export function puedeActualizarResultadoPartido(
  partido: { estado: string; fechaHora: string },
  resultadoSincronizable: boolean | undefined,
  ahora: Date = new Date()
): boolean {
  if (!resultadoSincronizable) return false
  if (partido.estado === 'finalizado' || partido.estado === 'cancelado') return false
  return new Date(partido.fechaHora).getTime() <= ahora.getTime()
}
