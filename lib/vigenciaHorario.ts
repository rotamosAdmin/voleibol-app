const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/

/**
 * Feature #75: validación de la vigencia (`vigente_desde`/`vigente_hasta`) de
 * un horario planificado. Pura y sin dependencias de servidor, para poder usarla
 * igual en la Server Action (que es la que manda) y en el formulario.
 *
 * `finTemporada` es la `fecha_fin` de la temporada del equipo (YYYY-MM-DD):
 * un horario no puede prolongarse más allá de ella.
 *
 * Devuelve el mensaje de error, o `null` si la vigencia es válida.
 */
export function errorVigenciaHorario(desde: string, hasta: string, finTemporada?: string | null): string | null {
  if (!FECHA_ISO.test(desde)) return 'Indica la fecha de inicio del horario.'
  if (!FECHA_ISO.test(hasta)) return 'Indica la fecha de fin del horario.'
  if (hasta < desde) return 'La fecha de fin no puede ser anterior a la de inicio.'
  if (finTemporada && hasta > finTemporada) {
    return 'La fecha de fin no puede ser posterior al final de la temporada.'
  }
  return null
}

/** «15/10/2026» a partir de «2026-10-15». */
export function formatearFechaVigencia(fechaISO: string): string {
  const [anio, mes, dia] = fechaISO.split('-')
  return `${dia}/${mes}/${anio}`
}

/** Texto de la vigencia de una fila: «Del 01/10/2026 al 30/06/2027» o «Desde … · Sin fecha de fin». */
export function textoVigenciaHorario(desde: string, hasta: string | null): string {
  return hasta
    ? `Del ${formatearFechaVigencia(desde)} al ${formatearFechaVigencia(hasta)}`
    : `Desde ${formatearFechaVigencia(desde)} · Sin fecha de fin`
}
