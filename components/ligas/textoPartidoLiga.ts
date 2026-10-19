import { formatearDetalleSets } from '@/lib/formatearDetalleSets'
import type { SetLiga } from '@/lib/ligas/resultadoPartidoLiga'

const ZONA = 'Europe/Madrid'

/** «sáb 18 oct · 10:30», en la zona del club (feature #831). */
export function textoFechaHoraPartidoLiga(fechaHora: string): string {
  const fecha = new Date(fechaHora)
  const dia = fecha.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', timeZone: ZONA })
  const hora = fecha.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: ZONA })
  return `${dia} · ${hora}`
}

/** «10:12», la hora de un instante (ISO) en la zona del club (feature #876). */
export function textoHoraLiga(instante: string | Date): string {
  return new Date(instante).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: ZONA })
}

/** «10:12:45», la hora de un instante (ISO) con segundos, en la zona del club (feature #876). */
export function textoHoraSegundosLiga(instante: string | Date): string {
  return new Date(instante).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: ZONA })
}

/** «sáb 18 oct · 10:12», un instante (ISO) con su día, en la zona del club (feature #876). */
export function textoDiaHoraLiga(instante: string | Date): string {
  const fecha = new Date(instante)
  const dia = fecha.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', timeZone: ZONA })
  return `${dia} · ${textoHoraLiga(fecha)}`
}

/** Parciales por set («25-20, 18-25, 15-12») desde el local, o `null` sin sets. */
export function textoParcialesLiga(sets: readonly SetLiga[]): string | null {
  return formatearDetalleSets(sets.map((s) => ({ favor: s.local, contra: s.visitante })))
}
