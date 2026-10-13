import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'

/**
 * Feature #764: modalidad, sets por partido y fecha de fin de una
 * competición (`competiciones.modalidad`/`sets_por_partido`/`fecha_fin`).
 * Mismas reglas que las restricciones de la tabla: pista a 5 o a 3, playa
 * a 3, y en ambas `null` = sin número fijo (amistosos, no se valida el
 * marcador).
 */
export const MODALIDADES = ['pista', 'playa'] as const
export type Modalidad = (typeof MODALIDADES)[number]

export const ETIQUETA_MODALIDAD: Record<Modalidad, string> = {
  pista: 'Voleibol pista',
  playa: 'Voleibol playa',
}

export type SetsPorPartido = 5 | 3 | null

export function opcionesSets(modalidad: Modalidad): SetsPorPartido[] {
  return modalidad === 'playa' ? [3, null] : [5, 3, null]
}

export function setsPorDefecto(modalidad: Modalidad): SetsPorPartido {
  return modalidad === 'playa' ? 3 : 5
}

export function etiquetaSets(sets: SetsPorPartido): string {
  return sets === null ? 'Sin número fijo (amistosos)' : `A ${sets} sets`
}

/** Sets que hay que ganar para llevarse el partido: 3 a 5 sets, 2 a 3 sets; `null` si no hay número fijo. */
export function setsParaGanar(sets: SetsPorPartido): number | null {
  return sets === null ? null : Math.ceil(sets / 2)
}

export type ReglasCompeticion = {
  modalidad: Modalidad
  setsPorPartido: SetsPorPartido
  /** `YYYY-MM-DD`, inclusiva; `null` = sin fecha de fin. */
  fechaFin: string | null
}

const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/

/** Mensaje de error si las reglas no son válidas, o `null`. */
export function errorReglasCompeticion(reglas: ReglasCompeticion): string | null {
  if (!(MODALIDADES as readonly string[]).includes(reglas.modalidad)) return 'Selecciona la modalidad.'
  if (!opcionesSets(reglas.modalidad).includes(reglas.setsPorPartido)) {
    return reglas.modalidad === 'playa' ? 'En voleibol playa los partidos son a 3 sets o sin número fijo.' : 'Selecciona el número de sets.'
  }
  if (reglas.fechaFin !== null && (!FECHA_ISO.test(reglas.fechaFin) || Number.isNaN(Date.parse(reglas.fechaFin)))) {
    return 'La fecha de fin no es válida.'
  }
  return null
}

/**
 * La fecha de fin es inclusiva: ese día todavía se sincroniza, desde el
 * siguiente (hora del club) ya no.
 */
export function competicionTerminada(fechaFin: string | null, hoyISO: string = fechaHoyEnZonaClub().fechaISO): boolean {
  return fechaFin !== null && fechaFin < hoyISO
}

/**
 * Condición SQL equivalente a `!competicionTerminada` sobre el alias de
 * `competiciones` indicado — para las consultas que eligen qué sincronizar.
 */
export function sqlCompeticionVigente(alias: string): string {
  return `(${alias}.fecha_fin is null or ${alias}.fecha_fin >= (now() at time zone 'Europe/Madrid')::date)`
}

/** `YYYY-MM-DD` → `DD/MM/AAAA`. */
export function fechaFinLegible(fechaFin: string): string {
  const [anio, mes, dia] = fechaFin.split('-')
  return `${dia}/${mes}/${anio}`
}

export function errorCompeticionTerminada(fechaFin: string): string {
  return `La competición terminó el ${fechaFinLegible(fechaFin)}: ya no se sincroniza. Quita o retrasa la fecha de fin para volver a sincronizarla.`
}
