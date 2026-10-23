import { DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS } from '@/lib/duracionEntrenamiento'

/**
 * Feature #827: entrenamiento compartido entre dos equipos (p. ej. ADULTOS 1
 * y ADULTOS 2, que entrenan juntos). Dos horarios planificados de equipos
 * distintos se pueden compartir solo si coinciden exactamente — misma
 * cancha, mismo día, misma hora de inicio y misma duración —; cualquier otro
 * solape en la misma cancha sigue siendo un conflicto que bloquea.
 *
 * Lógica pura, compartida por la ficha de equipo (crear y editar) y la
 * importación de horarios por CSV. El servidor lo vuelve a comprobar al
 * guardar (`lib/db/comparticionHorarios.ts`).
 */

export type HorarioCandidatoComparticion = {
  id: string
  equipo_id: string
  dia_semana: number
  hora_inicio: string
  duracion_minutos: number | null
  compartido_con_id: string | null
}

export type FranjaHorario = {
  equipoId: string
  diaSemana: number
  /** `HH:MM` o `HH:MM:SS`. */
  horaInicio: string
  duracionMinutos: number
  /** El propio horario si se está editando (para reconocer a su pareja actual). */
  horarioId?: string | null
}

/**
 * La pareja con la que se puede compartir, dados los horarios que se solapan
 * en la misma cancha: exactamente uno, de otro equipo, en la misma franja y
 * sin compartir ya con un tercero. `null` si no hay ninguno así (el solape
 * es un conflicto).
 */
export function parejaCompartible<T extends HorarioCandidatoComparticion>(
  conflictosCancha: T[],
  franja: FranjaHorario
): T | null {
  if (conflictosCancha.length !== 1) return null
  const [candidato] = conflictosCancha
  if (candidato.equipo_id === franja.equipoId) return null
  if (candidato.dia_semana !== franja.diaSemana) return null
  if (candidato.hora_inicio.slice(0, 5) !== franja.horaInicio.slice(0, 5)) return null
  if ((candidato.duracion_minutos ?? DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS) !== franja.duracionMinutos) return null
  if (candidato.compartido_con_id && candidato.compartido_con_id !== (franja.horarioId ?? null)) return null
  return candidato
}

/** Texto de la cancha de un horario compartido: «Cancha 1 · con ADULTOS 2». */
export function canchaConPareja(canchaNombre: string | null, equipoPareja: string | null): string | null {
  if (!equipoPareja) return canchaNombre
  return canchaNombre ? `${canchaNombre} · con ${equipoPareja}` : `Con ${equipoPareja}`
}
