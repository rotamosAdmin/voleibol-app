/**
 * Feature #689: un partido sincronizado que la federación todavía no ha
 * programado (`partidos.fecha_por_confirmar`) tiene como `eventos.fecha_hora`
 * solo la fecha de referencia de su jornada, a las 00:00. En las listas de
 * partidos se muestra este texto en lugar de la fecha y la hora (la fecha se
 * sigue usando para ordenar); en las vistas por día u hora (cuadrante, "Hoy",
 * "Mi semana", "Esta semana") el partido no aparece hasta que tenga fecha.
 */
export const TEXTO_FECHA_POR_CONFIRMAR = 'Fecha y hora por confirmar'
