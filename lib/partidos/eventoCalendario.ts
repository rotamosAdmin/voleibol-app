/**
 * «Guardar en calendario» de un partido (feature #807): el evento y cómo
 * llega a cada calendario — Google Calendar y Outlook con su enlace de
 * creación de evento (se abre con los datos rellenos y la persona lo
 * guarda), Apple Calendar con un fichero `.ics` (que también abre Outlook de
 * escritorio). Todo en el navegador, sin servidor: vale igual en la web
 * pública estática.
 */

/** Duración supuesta de un partido: la federación solo da la hora de inicio. */
const DURACION_MS = 2 * 60 * 60 * 1000

export type DatosEventoPartido = {
  id: string
  fechaHora: string
  equipoNombre: string
  rival: string
  esLocal: boolean
  pabellonNombre?: string | null
  pabellonDireccion?: string | null
  lugar?: string | null
  direccion?: string | null
  jornada?: string | null
  /** Competición o tipo de partido, para la descripción. */
  competicion?: string | null
  /** Nombre del club, al principio de la descripción. */
  nombreClub?: string | null
}

export type EventoCalendario = {
  uid: string
  titulo: string
  inicio: Date
  fin: Date
  lugar: string | null
  descripcion: string | null
}

/**
 * Solo partidos que aún no han empezado, ni finalizados ni cancelados, y
 * con fecha y hora confirmadas (los «por confirmar» llevan la fecha de su
 * jornada, no la real).
 */
export function puedeGuardarEnCalendario(
  partido: { estado: string; fechaHora: string; fechaPorConfirmar?: boolean },
  ahora: Date = new Date()
): boolean {
  if (partido.fechaPorConfirmar) return false
  if (partido.estado === 'finalizado' || partido.estado === 'cancelado') return false
  return new Date(partido.fechaHora).getTime() > ahora.getTime()
}

/**
 * «Voleibol: Local vs Visitante» (el deporte, para distinguirlo de otros
 * eventos deportivos del calendario), instalación y dirección (sin el
 * prefijo «Local ·» de la app) y, en la descripción, club, competición y
 * jornada.
 */
export function eventoCalendarioPartido(partido: DatosEventoPartido): EventoCalendario {
  const inicio = new Date(partido.fechaHora)
  const [local, visitante] = partido.esLocal ? [partido.equipoNombre, partido.rival] : [partido.rival, partido.equipoNombre]
  const instalacion = partido.esLocal && partido.pabellonNombre
    ? [partido.pabellonNombre, partido.pabellonDireccion]
    : [partido.lugar, partido.direccion]
  const lugar = instalacion.map((t) => t?.trim()).filter(Boolean).join(', ') || null
  const descripcion =
    [partido.nombreClub, partido.competicion, partido.jornada ? `Jornada ${partido.jornada}` : null].filter(Boolean).join(' · ') || null

  return {
    uid: `partido-${partido.id}@rotamos`,
    titulo: `Voleibol: ${local} vs ${visitante}`,
    inicio,
    fin: new Date(inicio.getTime() + DURACION_MS),
    lugar,
    descripcion,
  }
}

/** 20261018T100000Z */
function fechaUtcCompacta(fecha: Date): string {
  return fecha.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

export function enlaceGoogleCalendar(evento: EventoCalendario): string {
  const params = new URLSearchParams({ action: 'TEMPLATE', text: evento.titulo, dates: `${fechaUtcCompacta(evento.inicio)}/${fechaUtcCompacta(evento.fin)}` })
  if (evento.descripcion) params.set('details', evento.descripcion)
  if (evento.lugar) params.set('location', evento.lugar)
  return `https://calendar.google.com/calendar/render?${params}`
}

/** Outlook en la web (outlook.com y cuentas de Microsoft 365). */
export function enlaceOutlook(evento: EventoCalendario): string {
  const params = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject: evento.titulo,
    startdt: evento.inicio.toISOString(),
    enddt: evento.fin.toISOString(),
  })
  if (evento.descripcion) params.set('body', evento.descripcion)
  if (evento.lugar) params.set('location', evento.lugar)
  return `https://outlook.live.com/calendar/0/action/compose?${params}`
}

/** Texto de un campo iCalendar (RFC 5545 §3.3.11). */
function escaparIcs(texto: string): string {
  return texto.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1')
}

/** Fichero `.ics` con un único evento (Apple Calendar, Outlook de escritorio…). */
export function contenidoIcs(evento: EventoCalendario, ahora: Date = new Date()): string {
  const lineas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Rotamos//Partidos//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${evento.uid}`,
    `DTSTAMP:${fechaUtcCompacta(ahora)}`,
    `DTSTART:${fechaUtcCompacta(evento.inicio)}`,
    `DTEND:${fechaUtcCompacta(evento.fin)}`,
    `SUMMARY:${escaparIcs(evento.titulo)}`,
    ...(evento.lugar ? [`LOCATION:${escaparIcs(evento.lugar)}`] : []),
    ...(evento.descripcion ? [`DESCRIPTION:${escaparIcs(evento.descripcion)}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return `${lineas.join('\r\n')}\r\n`
}

/** Nombre del `.ics` descargado: partido-2026-10-18.ics */
export function nombreFicheroIcs(evento: EventoCalendario): string {
  return `partido-${evento.inicio.toISOString().slice(0, 10)}.ics`
}
