/**
 * Duración de un entrenamiento (feature #674, Ajustes › General). El máximo
 * es el tope que ya aplicaban los formularios de horario, el de puntual y la
 * importación CSV; el mínimo y el máximo son también el CHECK de
 * `clubes.duracion_entrenamiento_minutos`.
 *
 * La duración por defecto del club solo precarga la hora de fin al crear un
 * entrenamiento nuevo. Los `?? 90` que leen eventos existentes con
 * `duracion_minutos` NULL no la usan a propósito: cambiar el ajuste no debe
 * mover entrenamientos ya creados.
 */
export const DURACION_ENTRENAMIENTO_MINIMA_MINUTOS = 15
export const DURACION_ENTRENAMIENTO_MAXIMA_MINUTOS = 180
export const DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS = 90

/**
 * Duración de un horario o un entrenamiento puntual concretos: mayor que 0 y
 * hasta el máximo (el mínimo de 15 es solo para la duración por defecto del
 * club). Es también el CHECK de `eventos` y `horarios_planificados`.
 * Devuelve el mensaje de error, o `null` si es válida.
 */
export function errorDuracionEntrenamiento(minutos: number): string | null {
  if (!Number.isInteger(minutos) || minutos <= 0) return 'La hora de fin debe ser distinta de la hora de inicio.'
  if (minutos > DURACION_ENTRENAMIENTO_MAXIMA_MINUTOS) return 'Un entrenamiento no puede durar más de 3 horas.'
  return null
}

export type ResultadoValidarDuracion = { ok: true; minutos: number } | { ok: false; error: string }

/** Valida la duración por defecto tal cual llega del formulario (texto) o de la acción. */
export function validarDuracionEntrenamiento(entrada: unknown): ResultadoValidarDuracion {
  const texto = typeof entrada === 'number' ? String(entrada) : typeof entrada === 'string' ? entrada.trim() : ''
  if (texto === '') return { ok: false, error: 'Indica la duración en minutos.' }
  if (!/^\d+$/.test(texto)) return { ok: false, error: 'La duración debe ser un número entero de minutos.' }
  const minutos = Number(texto)
  if (minutos < DURACION_ENTRENAMIENTO_MINIMA_MINUTOS || minutos > DURACION_ENTRENAMIENTO_MAXIMA_MINUTOS) {
    return {
      ok: false,
      error: `La duración debe estar entre ${DURACION_ENTRENAMIENTO_MINIMA_MINUTOS} y ${DURACION_ENTRENAMIENTO_MAXIMA_MINUTOS} minutos (3 horas).`,
    }
  }
  return { ok: true, minutos }
}
