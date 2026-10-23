import { DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS } from '@/lib/duracionEntrenamiento'

/**
 * Bugfix #146: un entrenamiento ha terminado cuando su inicio + duración ya
 * ha pasado (90 minutos si la duración es nula). Un entrenamiento terminado
 * se queda en el estado en que estuviera: la interfaz no ofrece cancelarlo
 * ni deshacer su cancelación. Mismo criterio que las funciones SQL
 * `cancelar_entrenamiento`, `cancelar_ocurrencia_horario`,
 * `deshacer_cancelacion_entrenamiento` y `deshacer_cancelacion_ocurrencia`,
 * que son la barrera real.
 */
export function entrenamientoTerminado(
  fechaHora: string | Date,
  duracionMinutos: number | null | undefined,
  ahora: Date = new Date()
): boolean {
  const fin = new Date(fechaHora).getTime() + (duracionMinutos ?? DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS) * 60000
  return fin <= ahora.getTime()
}
