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

/** Parciales por set («25-20, 18-25, 15-12») desde el local, o `null` sin sets. */
export function textoParcialesLiga(sets: readonly SetLiga[]): string | null {
  return formatearDetalleSets(sets.map((s) => ({ favor: s.local, contra: s.visitante })))
}
