/**
 * Único punto de formateo de fechas de la app (`es-ES`). Dos familias:
 *
 * - **Instantes** (`timestamptz`, ISO con desfase o `Date`): se muestran en
 *   la zona del club, que se pasa siempre (`obtenerZonaClub()` en el
 *   servidor, `useZonaClub()` en el cliente).
 * - **Fechas de calendario** (`YYYY-MM-DD`, sin hora): no dependen de
 *   ninguna zona; se anclan al mediodía UTC para que ni el servidor ni el
 *   navegador las muevan de día.
 */

type Instante = string | Date

function aDate(instante: Instante): Date {
  return typeof instante === 'string' ? new Date(instante) : instante
}

function capitalizar(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

/** Formatea un instante en la zona del club con las opciones de `Intl` dadas (para lo que no cubren los helpers de abajo). */
export function formatearEnZona(instante: Instante, zona: string, opciones: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('es-ES', { ...opciones, timeZone: zona }).format(aDate(instante))
}

/** «18/10/2026, 10:30» — o «Nunca» sin fecha. */
export function formatoFecha(instante: Instante | null, zona: string): string {
  if (!instante) return 'Nunca'
  return formatearEnZona(instante, zona, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

/** «18/10, 10:30». */
export function diaMesHora(instante: Instante, zona: string): string {
  return formatearEnZona(instante, zona, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

/** «18 oct 2026». */
export function fechaMediana(instante: Instante, zona: string): string {
  return formatearEnZona(instante, zona, { day: 'numeric', month: 'short', year: 'numeric' })
}

/** «18 oct». */
export function diaMesCortoEnZona(instante: Instante, zona: string): string {
  return formatearEnZona(instante, zona, { day: 'numeric', month: 'short' })
}

/** «sáb 18 oct · 10:30». */
export function diaHora(instante: Instante, zona: string): string {
  return `${formatearEnZona(instante, zona, { weekday: 'short', day: 'numeric', month: 'short' })} · ${horaEnZona(instante, zona)}`
}

/** «18/10/2026». */
export function fechaCorta(instante: Instante, zona: string): string {
  return formatearEnZona(instante, zona, { day: '2-digit', month: '2-digit', year: 'numeric' })
}

/** «8/3/2026», sin ceros — el de la fecha de los emails de huecos de cancha. */
export function fechaNumerica(instante: Instante, zona: string): string {
  return aDate(instante).toLocaleDateString('es-ES', { timeZone: zona })
}

/** «18/10/2026, 10:30:00» — el formato de los emails. */
export function fechaHoraCompleta(instante: Instante, zona: string): string {
  return aDate(instante).toLocaleString('es-ES', { timeZone: zona })
}

/** «10:30». */
export function horaEnZona(instante: Instante, zona: string): string {
  return formatearEnZona(instante, zona, { hour: '2-digit', minute: '2-digit' })
}

/** «10:12:45». */
export function horaConSegundos(instante: Instante, zona: string): string {
  return formatearEnZona(instante, zona, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

/** «Domingo, 18 de octubre de 2026» (o sin año). */
export function fechaLarga(instante: Instante, zona: string, { conAnio = true }: { conAnio?: boolean } = {}): string {
  return capitalizar(
    formatearEnZona(instante, zona, { weekday: 'long', day: 'numeric', month: 'long', ...(conAnio ? { year: 'numeric' } : {}) })
  )
}

/** «18 de octubre de 2026» — fecha de una versión de un texto legal. */
export function fechaVersion(instante: Instante, zona: string): string {
  return formatearEnZona(instante, zona, { day: 'numeric', month: 'long', year: 'numeric' })
}

/**
 * Caja de fecha de las filas y cabeceras de partido: «DOM», «18», «OCT» y
 * «10:30». `diaNumerico` quita el cero inicial del día.
 */
export function partesFechaCaja(
  instante: Instante,
  zona: string,
  { diaNumerico = false }: { diaNumerico?: boolean } = {}
): { diaSemana: string; dia: string; mes: string; hora: string } {
  const fecha = aDate(instante)
  return {
    diaSemana: formatearEnZona(fecha, zona, { weekday: 'short' }).slice(0, 3).toUpperCase(),
    dia: formatearEnZona(fecha, zona, { day: diaNumerico ? 'numeric' : '2-digit' }),
    mes: formatearEnZona(fecha, zona, { month: 'short' }).slice(0, 3).toUpperCase(),
    hora: horaEnZona(fecha, zona),
  }
}

/** Formatea una fecha de calendario (`YYYY-MM-DD`), sin zona. */
export function formatearDiaCalendario(fechaISO: string, opciones: Intl.DateTimeFormatOptions): string {
  return new Date(`${fechaISO}T12:00:00Z`).toLocaleDateString('es-ES', { ...opciones, timeZone: 'UTC' })
}

/** «6 oct». */
export function diaMesCorto(fechaISO: string): string {
  return formatearDiaCalendario(fechaISO, { day: 'numeric', month: 'short' })
}

/** «6 oct – 12 oct»: rango de una semana de los cuadrantes y calendarios. */
export function rangoSemana(inicioISO: string, finISO: string): string {
  return `${diaMesCorto(inicioISO)} – ${diaMesCorto(finISO)}`
}

/** «15/10/2026» a partir de «2026-10-15»: por texto, sin pasar por `Date`. */
export function fechaCortaDeDia(fechaISO: string): string {
  const [anio, mes, dia] = fechaISO.slice(0, 10).split('-')
  return `${dia}/${mes}/${anio}`
}

/** «Lunes, 20 de octubre de 2026» de una fecha de calendario (o sin año). */
export function fechaLargaDeDia(fechaISO: string, { conAnio = true }: { conAnio?: boolean } = {}): string {
  return capitalizar(
    formatearDiaCalendario(fechaISO, { weekday: 'long', day: 'numeric', month: 'long', ...(conAnio ? { year: 'numeric' } : {}) })
  )
}
