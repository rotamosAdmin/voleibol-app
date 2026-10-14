/**
 * Feature #799: resultado de un partido puesto a mano desde «Gestionar
 * partido». Sets obligatorios; parciales opcionales (ninguno, o uno por set
 * jugado). Vale para la validación del formulario y de la Server Action.
 */
export type DatosResultadoManual = {
  setsFavor: number
  setsContra: number
  /** Puntos de cada set, en orden, desde nuestro equipo. Vacío si no se conocen. */
  parciales: { favor: number; contra: number }[]
}

/** Etiqueta de un partido con resultado manual (`StatusBadge` neutro en filas y detalles). */
export const ETIQUETA_RESULTADO_MANUAL = 'Resultado manual'

/** Máximo de sets de un partido (5 columnas fijas `set1..set5` en `partidos`). */
export const MAXIMO_SETS_PARTIDO = 5

function entero(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0
}

/**
 * Error de validación, o `null` si el resultado es válido. Con
 * `setsPorPartido` (5 o 3, feature #764) el ganador llega exactamente a 3 o
 * a 2 sets y el perdedor se queda por debajo; sin número fijo, basta con
 * que haya ganador.
 */
export function validarResultadoManual(datos: DatosResultadoManual, setsPorPartido: number | null): string | null {
  const { setsFavor, setsContra, parciales } = datos
  if (!entero(setsFavor) || !entero(setsContra)) return 'Indica los sets de cada equipo.'
  if (setsFavor === setsContra) return 'Un partido de voleibol no puede terminar en empate.'
  if (setsFavor + setsContra > MAXIMO_SETS_PARTIDO) return `Un partido no puede tener más de ${MAXIMO_SETS_PARTIDO} sets.`

  if (setsPorPartido) {
    const paraGanar = Math.ceil(setsPorPartido / 2)
    if (Math.max(setsFavor, setsContra) !== paraGanar) {
      return `En esta competición gana quien llega a ${paraGanar} sets.`
    }
  }

  if (parciales.length === 0) return null
  if (parciales.length !== setsFavor + setsContra) {
    return 'Indica los puntos de todos los sets jugados, o de ninguno.'
  }
  for (const [i, set] of parciales.entries()) {
    if (!entero(set.favor) || !entero(set.contra)) return `Indica los puntos del set ${i + 1}.`
    if (set.favor === set.contra) return `El set ${i + 1} no puede terminar en empate.`
  }
  const ganadosFavor = parciales.filter((s) => s.favor > s.contra).length
  if (ganadosFavor !== setsFavor || parciales.length - ganadosFavor !== setsContra) {
    return 'Los puntos de los sets no coinciden con el resultado.'
  }
  // El partido termina en cuanto alguien gana el set decisivo.
  const ultimo = parciales[parciales.length - 1]
  if (ultimo.favor > ultimo.contra !== setsFavor > setsContra) {
    return 'El último set tiene que ganarlo el ganador del partido.'
  }
  return null
}
