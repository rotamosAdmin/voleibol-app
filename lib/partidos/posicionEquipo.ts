import { esEquipoDescanso, TEXTO_DESCANSA_JORNADA } from '@/lib/partidos/descanso'

/**
 * Feature #799: posición en la clasificación con la que cada equipo llega
 * al partido («3º»). La guarda `CompetitionService` en
 * `partidos.posicion_propia`/`posicion_rival` mientras el partido no ha
 * empezado; `null` sin jornadas disputadas, sin competición o sin el rival
 * en la clasificación.
 */
export function textoPosicion(posicion: number | null | undefined): string | null {
  return posicion != null && posicion > 0 ? `${posicion}º` : null
}

/** «Juvenil (3º)», o el nombre solo si no hay posición. */
export function nombreConPosicion(nombre: string, posicion: number | null | undefined): string {
  const texto = textoPosicion(posicion)
  return texto ? `${nombre} (${texto})` : nombre
}

/** «Juvenil (3º) vs CV Leganés (5º)»: las listas compactas de partidos. */
export function textoEnfrentamiento(partido: {
  equipoNombre: string
  rival: string
  posicionPropia?: number | null
  posicionRival?: number | null
}): string {
  if (esEquipoDescanso(partido.rival)) return `${nombreConPosicion(partido.equipoNombre, partido.posicionPropia)} · ${TEXTO_DESCANSA_JORNADA}`
  return `${nombreConPosicion(partido.equipoNombre, partido.posicionPropia)} vs ${nombreConPosicion(partido.rival, partido.posicionRival)}`
}
