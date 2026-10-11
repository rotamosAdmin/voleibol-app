/**
 * Feature #689: un partido sincronizado que la federación todavía no ha
 * programado (`partidos.fecha_por_confirmar`) tiene como `eventos.fecha_hora`
 * solo la fecha de referencia de su jornada, a las 00:00. En las listas de
 * partidos se muestra esa fecha (feature #743; antes la caja de fecha
 * quedaba en "—") y este texto en lugar de la hora — la fecha también ordena
 * y filtra; en las vistas por día u hora (cuadrante, "Hoy", "Mi semana",
 * "Esta semana") el partido no aparece hasta que tenga hora, porque puede
 * jugarse otro día de ese fin de semana.
 */
export const TEXTO_FECHA_POR_CONFIRMAR = 'Fecha y hora por confirmar'
