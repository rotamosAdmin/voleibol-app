import { fechaCortaDeDia } from '@/lib/formatoFecha'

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
export function competicionTerminada(fechaFin: string | null, hoyISO: string): boolean {
  return fechaFin !== null && fechaFin < hoyISO
}

/**
 * Condición SQL equivalente a `!competicionTerminada` sobre el alias de
 * `competiciones` indicado — para las consultas que eligen qué sincronizar.
 */
export function sqlCompeticionVigente(alias: string): string {
  return `(${alias}.fecha_fin is null or ${alias}.fecha_fin >= fecha_hoy_club())`
}

/**
 * Orden SQL de las competiciones de un equipo (bugfix #1030): la que
 * termina más tarde primero (sin fecha de fin, antes que todas) y, a
 * igualdad, la más reciente. Así las vigentes (sin fecha de fin o con ella
 * sin pasar) van siempre delante de las terminadas, sin depender del día.
 * Las vistas de un solo equipo muestran la primera, así que nunca es una
 * terminada si hay otra en curso.
 */
function ordenCompeticiones(fechaFin: string, creadaEn: string, id: string): string {
  return `${fechaFin} desc nulls first, ${creadaEn} desc, ${id}`
}

/** `ordenCompeticiones` sobre el alias de `competiciones` indicado. */
export function sqlOrdenCompeticiones(alias: string): string {
  return ordenCompeticiones(`${alias}.fecha_fin`, `${alias}.created_at`, `${alias}.id`)
}

/** `ordenCompeticiones` sobre las columnas de la vista `web_publica_clasificaciones`. */
export const SQL_ORDEN_COMPETICIONES_WEB_PUBLICA = ordenCompeticiones('competicion_fecha_fin', 'competicion_creada_en', 'competicion_id')

export function errorCompeticionTerminada(fechaFin: string): string {
  return `La competición terminó el ${fechaCortaDeDia(fechaFin)}: ya no se sincroniza. Quita o retrasa la fecha de fin para volver a sincronizarla.`
}
