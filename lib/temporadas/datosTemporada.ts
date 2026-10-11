/**
 * Datos de una temporada compartidos por la pantalla de Temporadas
 * (feature #749): selector, franja, tarjeta "Datos generales" y las Server
 * Actions de alta/edición, que validan lo mismo que el formulario.
 */

export type TemporadaResumen = {
  id: string
  nombre: string
  fecha_inicio: string
  fecha_fin: string
  activa: boolean
  cerrada: boolean
}

export type CamposTemporada = { nombre: string; fechaInicio: string; fechaFin: string }

export type ErroresTemporada = Partial<Record<keyof CamposTemporada, string>>

// Fechas de tipo `date` (sin hora): se formatean directamente desde el ISO
// ("AAAA-MM-DD"), sin pasar por `Date`/zona horaria, para no arriesgar un
// desplazamiento de día.
export function formatoFechaSolo(fechaISO: string): string {
  const [anio, mes, dia] = fechaISO.split('-')
  return `${dia}/${mes}/${anio}`
}

export function estadoTemporada(temporada: Pick<TemporadaResumen, 'activa' | 'cerrada'>): 'Activa' | 'Inactiva' | 'Cerrada' {
  if (temporada.cerrada) return 'Cerrada'
  return temporada.activa ? 'Activa' : 'Inactiva'
}

/** Errores por campo (vacío si es válido). Las fechas ISO se comparan como texto. */
export function validarDatosTemporada({ nombre, fechaInicio, fechaFin }: CamposTemporada): ErroresTemporada {
  const errores: ErroresTemporada = {}
  if (!nombre.trim()) errores.nombre = 'Indica el nombre de la temporada.'
  if (!fechaInicio) errores.fechaInicio = 'Indica la fecha de inicio.'
  if (!fechaFin) errores.fechaFin = 'Indica la fecha de fin.'
  else if (fechaInicio && fechaFin < fechaInicio) errores.fechaFin = 'La fecha de fin no puede ser anterior a la de inicio.'
  return errores
}

/** Primer error, para las Server Actions (que devuelven un único mensaje). */
export function primerErrorTemporada(campos: CamposTemporada): string | null {
  return Object.values(validarDatosTemporada(campos))[0] ?? null
}
