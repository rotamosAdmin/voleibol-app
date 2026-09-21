/**
 * `eventos.duracion_minutos` es siempre `NULL` para un partido (nadie lo
 * rellena al crearlo/editarlo, issue #345/#346) — a diferencia de un
 * entrenamiento, un partido no tiene una duración fija conocida de
 * antemano. Este valor es solo una estimación visual/de comprobación de
 * conflicto (issue #348): posiciona la tarjeta en el cuadrante y acota la
 * franja que se pasa a `comprobar_conflicto_horario()`. Nunca se guarda en
 * `eventos.duracion_minutos`.
 */
export const DURACION_PARTIDO_MINUTOS_POR_DEFECTO = 120
