/**
 * Zona horaria del club (Ajustes › General, `clubes.zona_horaria`). Todas
 * las funciones que dependen de ella la reciben como parámetro obligatorio:
 * en el servidor sale de `obtenerZonaClub()` (lib/club.ts) y en el cliente de
 * `useZonaClub()` (components/ProveedorZonaClub.tsx). Ninguna usa la zona
 * del ordenador que ejecuta el código (Vercel corre en UTC).
 */

/** Valor por defecto de `clubes.zona_horaria` y de un `datos.json` de la web pública que no la trae. */
export const ZONA_HORARIA_POR_DEFECTO = 'Europe/Madrid'

const DIAS: Record<string, number> = {
  Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
}

/** `zona` es un identificador IANA que entiende este entorno (`Intl`). */
export function esZonaHorariaValida(zona: string): boolean {
  if (!zona || zona !== zona.trim()) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zona })
    return true
  } catch {
    return false
  }
}

/** Zonas IANA que se ofrecen en Ajustes › General, en orden alfabético. */
export function zonasHorariasDisponibles(): string[] {
  return [...Intl.supportedValuesOf('timeZone')].sort()
}

/**
 * Opciones del selector de Ajustes › General: cada zona con su desfase del
 * momento («Atlantic/Canary (GMT+01:00)»). Incluye `actual` aunque este
 * entorno no la liste (un alias que Postgres sí admite).
 */
export function opcionesZonaHoraria(actual: string, referencia: Date = new Date()): { valor: string; etiqueta: string }[] {
  const zonas = zonasHorariasDisponibles()
  if (!zonas.includes(actual)) zonas.unshift(actual)
  return zonas.map((zona) => ({ valor: zona, etiqueta: etiquetaZonaClub(zona, referencia) }))
}

/**
 * Devuelve la fecha de hoy (año, mes, día y día de la semana 0-6)
 * calculada en la zona horaria del club, sin importar en qué zona
 * horaria esté corriendo el código.
 */
export function fechaHoyEnZonaClub(zona: string, referencia: Date = new Date()) {
  const formateador = new Intl.DateTimeFormat('en-CA', {
    timeZone: zona,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  })

  const partes = formateador.formatToParts(referencia)
  const obtener = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? ''

  return {
    fechaISO: `${obtener('year')}-${obtener('month')}-${obtener('day')}`, // "2026-06-11"
    diaSemana: DIAS[obtener('weekday')] ?? 0,
  }
}

/**
 * Desfase de la zona respecto a UTC en un instante, con el formato
 * "+02:00" / "-03:00" — cambia solo con el horario de verano, no hace falta
 * gestionarlo a mano.
 */
function desfaseZona(zona: string, referencia: Date): string {
  const formateador = new Intl.DateTimeFormat('en-US', {
    timeZone: zona,
    timeZoneName: 'shortOffset',
  })
  const parte = formateador.formatToParts(referencia).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+0'
  const coincide = parte.match(/GMT([+-])(\d+)(?::(\d+))?/)
  if (!coincide) return '+00:00'
  const [, signo, horas, minutos] = coincide
  return `${signo}${horas.padStart(2, '0')}:${(minutos ?? '00').padStart(2, '0')}`
}

/**
 * Zona del club como se muestra en Ajustes › General: "Europe/Madrid
 * (GMT+02:00)", con el desfase del momento (cambia con el horario de verano).
 */
export function etiquetaZonaClub(zona: string, referencia: Date = new Date()): string {
  return `${zona} (GMT${desfaseZona(zona, referencia)})`
}

/** Hora "HH:MM" de un instante (por defecto, ahora) en la zona del club. */
export function horaAhoraEnZonaClub(zona: string, referencia: Date = new Date()): string {
  const formateador = new Intl.DateTimeFormat('en-GB', {
    timeZone: zona,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  return formateador.format(referencia)
}

/**
 * Combina una fecha (YYYY-MM-DD) con una hora "HH:MM" de la zona del club y
 * devuelve un ISO string con el desfase correcto, listo para guardar en una
 * columna timestamptz. Sirve tanto para hoy como para cualquier fecha futura.
 *
 * OBLIGATORIO para cualquier límite de rango de fecha que se compare contra
 * una columna timestamptz (`fecha_hora >= $1 and fecha_hora < $2`, etc.).
 * `pool` no fija `timezone` (sesión de Postgres en UTC por defecto) — un
 * literal sin offset como `` `${fecha}T00:00:00` `` se interpreta como
 * medianoche UTC, no medianoche en la zona del club, y hace desaparecer del
 * rango cualquier evento entre la medianoche real del club y esa hora
 * (bugfix #394). Para el límite superior de un día/rango, usar exclusivo con
 * el día siguiente (`construirFechaHora(zona, sumarDias(fecha, 1), '00:00')`),
 * no `<=` con `23:59:59` — evita además el hueco de precisión de los
 * milisegundos.
 */
export function construirFechaHora(zona: string, fechaISO: string, horaHHMM: string): string {
  const offset = desfaseZona(zona, new Date(`${fechaISO}T12:00:00Z`))
  return `${fechaISO}T${horaHHMM}:00${offset}`
}

/** Atajo para construir la fecha/hora de HOY en la zona del club. */
export function construirFechaHoraDeHoy(zona: string, horaHHMM: string, referencia: Date = new Date()): string {
  const { fechaISO } = fechaHoyEnZonaClub(zona, referencia)
  return construirFechaHora(zona, fechaISO, horaHHMM)
}

/**
 * Suma (o resta, con `n` negativo) días a una fecha (YYYY-MM-DD). Ancla al
 * mediodía antes de operar para no cruzar un cambio de horario de verano al
 * calcular el día siguiente/anterior (bugfix #394).
 */
export function sumarDias(fechaISO: string, n: number): string {
  const d = new Date(`${fechaISO}T12:00:00`)
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Día de la semana (0 = domingo … 6 = sábado) de una fecha de calendario (YYYY-MM-DD), sin zona. */
export function diaSemanaDe(fechaISO: string): number {
  return new Date(`${fechaISO}T12:00:00Z`).getUTCDay()
}

/** Primer día (01) del mes de una fecha (YYYY-MM-DD). */
export function primerDiaDelMes(fechaISO: string): string {
  return fechaISO.slice(0, 8) + '01'
}
