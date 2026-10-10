const ZONA_CLUB = 'Europe/Madrid'

const DIAS: Record<string, number> = {
  Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
}

/**
 * Devuelve la fecha de hoy (año, mes, día y día de la semana 0-6)
 * calculada en la zona horaria del club, sin importar en qué zona
 * horaria esté corriendo el servidor (Vercel usa UTC por defecto).
 */
export function fechaHoyEnZonaClub(referencia: Date = new Date()) {
  const formateador = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA_CLUB,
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
 * Devuelve el desfase horario actual del club respecto a UTC, con el
 * formato "+02:00" / "+01:00" — cambia solo con el horario de verano,
 * no hace falta gestionarlo a mano.
 */
function desfaseZonaClub(referencia: Date = new Date()): string {
  const formateador = new Intl.DateTimeFormat('en-US', {
    timeZone: ZONA_CLUB,
    timeZoneName: 'shortOffset',
  })
  const parte = formateador.formatToParts(referencia).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+0'
  const coincide = parte.match(/GMT([+-])(\d+)(?::(\d+))?/)
  if (!coincide) return '+00:00'
  const [, signo, horas, minutos] = coincide
  return `${signo}${horas.padStart(2, '0')}:${(minutos ?? '00').padStart(2, '0')}`
}

/**
 * Zona del club como se muestra en Ajustes › General (feature #674):
 * "Europe/Madrid (GMT+02:00)", con el desfase del momento (cambia con el
 * horario de verano). Solo lectura: la zona es fija hasta que sea
 * configurable (ver docs/TODO.md).
 */
export function etiquetaZonaClub(referencia: Date = new Date()): string {
  return `${ZONA_CLUB} (GMT${desfaseZonaClub(referencia)})`
}

/** Hora actual "HH:MM" en la zona del club — p. ej. para anclar un timestamp de prueba al instante real de ejecución en vez de a una hora fija. */
export function horaAhoraEnZonaClub(referencia: Date = new Date()): string {
  const formateador = new Intl.DateTimeFormat('en-GB', {
    timeZone: ZONA_CLUB,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  return formateador.format(referencia)
}

/**
 * Combina una fecha (YYYY-MM-DD) con una hora "HH:MM" y devuelve un ISO
 * string con el desfase correcto, listo para guardar en una columna
 * timestamptz. Sirve tanto para hoy como para cualquier fecha futura.
 *
 * OBLIGATORIO para cualquier límite de rango de fecha que se compare contra
 * una columna timestamptz (`fecha_hora >= $1 and fecha_hora < $2`, etc.).
 * `pool` no fija `timezone` (sesión de Postgres en UTC por defecto) — un
 * literal sin offset como `` `${fecha}T00:00:00` `` se interpreta como
 * medianoche UTC, no medianoche en Europe/Madrid. Con CEST/CET, eso desplaza
 * el límite 1-2h y hace desaparecer del rango cualquier evento entre la
 * medianoche real de Madrid y esa hora (bugfix #394, reproducido en
 * `app/entrenador/page.tsx` y otros 7 archivos con el mismo patrón). Para el
 * límite superior de un día/rango, usar exclusivo con el día siguiente
 * (`construirFechaHora(sumarDias(fecha, 1), '00:00')`), no `<=` con
 * `23:59:59` — evita además el hueco de precisión de los milisegundos.
 */
export function construirFechaHora(fechaISO: string, horaHHMM: string): string {
  const offset = desfaseZonaClub(new Date(`${fechaISO}T12:00:00`))
  return `${fechaISO}T${horaHHMM}:00${offset}`
}

/** Atajo para construir la fecha/hora de HOY (se sigue usando en la generación diaria). */
export function construirFechaHoraDeHoy(horaHHMM: string, referencia: Date = new Date()): string {
  const { fechaISO } = fechaHoyEnZonaClub(referencia)
  return construirFechaHora(fechaISO, horaHHMM)
}

/**
 * Suma (o resta, con `n` negativo) días a una fecha (YYYY-MM-DD). Ancla al
 * mediodía antes de operar para no cruzar el cambio de DST (CEST/CET) al
 * calcular el día siguiente/anterior (bugfix #394).
 */
export function sumarDias(fechaISO: string, n: number): string {
  const d = new Date(`${fechaISO}T12:00:00`)
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Primer día (01) del mes de una fecha (YYYY-MM-DD). */
export function primerDiaDelMes(fechaISO: string): string {
  return fechaISO.slice(0, 8) + '01'
}
