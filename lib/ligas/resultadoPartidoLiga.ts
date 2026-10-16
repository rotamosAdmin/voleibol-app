import type { ReglasLiga } from './reglasLiga'

// Resultado de un partido de liga (feature #831): estados, transiciones y
// validación del marcador por sets con las reglas de la edición (#828). Puro
// y sin dependencias de servidor: lo comparten el modal de resultado
// (cliente) y las Server Actions (servidor), que son la validación que cuenta.

export const ESTADOS_PARTIDO_LIGA = ['pendiente', 'en_curso', 'finalizado', 'no_jugado'] as const
export type EstadoPartidoLiga = (typeof ESTADOS_PARTIDO_LIGA)[number]

export const ETIQUETA_ESTADO_PARTIDO_LIGA: Record<EstadoPartidoLiga, string> = {
  pendiente: 'Pendiente',
  en_curso: 'En curso',
  finalizado: 'Finalizado',
  no_jugado: 'No jugado',
}

export const TONO_ESTADO_PARTIDO_LIGA: Record<EstadoPartidoLiga, 'info' | 'exito' | 'advertencia' | 'error' | 'neutral'> = {
  pendiente: 'neutral',
  en_curso: 'info',
  finalizado: 'exito',
  no_jugado: 'error',
}

/** Máximo de sets de un partido (5 columnas fijas `set1..set5` en `liga_partidos`). */
export const MAXIMO_SETS_LIGA = 5

/** Puntos de un set, desde el equipo local. */
export type SetLiga = { local: number; visitante: number }

/** Quién puede hacer cada cambio de estado: el árbitro solo lleva el partido, el organizador (admin/DT) además lo anula. */
export type Actor = 'arbitro' | 'organizador'

/** Cambios de estado posibles desde cada estado (los dos actores, ver `puedeCambiarEstado`). */
const TRANSICIONES: Record<EstadoPartidoLiga, readonly EstadoPartidoLiga[]> = {
  pendiente: ['en_curso', 'no_jugado'],
  en_curso: ['pendiente', 'finalizado', 'no_jugado'],
  // Para corregir un finalizado hay que volver a ponerlo en curso primero.
  finalizado: ['en_curso'],
  // Reabrir un anulado (si su cruce y su franja siguen libres).
  no_jugado: ['pendiente'],
}

/** Estados a los que solo llega el organizador (decide qué pasa con un no presentado). */
const SOLO_ORGANIZADOR: ReadonlySet<EstadoPartidoLiga> = new Set(['no_jugado'])

export function puedeCambiarEstado(desde: EstadoPartidoLiga, hasta: EstadoPartidoLiga, actor: Actor): boolean {
  if (!TRANSICIONES[desde].includes(hasta)) return false
  if (actor === 'arbitro' && (SOLO_ORGANIZADOR.has(hasta) || desde === 'no_jugado')) return false
  return true
}

/** El resultado se edita mientras el partido no esté finalizado ni anulado. */
export function resultadoEditable(estado: EstadoPartidoLiga): boolean {
  return estado === 'pendiente' || estado === 'en_curso'
}

type ReglasMarcador = Pick<ReglasLiga, 'setsPartido' | 'puntosSet' | 'puntosSetDecisivo' | 'diferenciaMinima'>

/** Sets que gana quien se lleva el partido (2 de 3, 3 de 5, 1 de 1). */
export function setsParaGanar(setsPartido: number): number {
  return Math.ceil(setsPartido / 2)
}

/** Puntos que hay que alcanzar en el set `indice` (0 = primero): el último posible es el de desempate. */
export function objetivoDelSet(reglas: ReglasMarcador, indice: number): number {
  return indice === reglas.setsPartido - 1 ? reglas.puntosSetDecisivo : reglas.puntosSet
}

function esPuntuacion(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 99
}

/**
 * Error del set `indice` si no es un set terminado válido, o `null`: el
 * ganador llega al objetivo con la diferencia mínima, y pasado el objetivo
 * gana exactamente por esa diferencia (26-24, no 27-24).
 */
export function errorDeSet(reglas: ReglasMarcador, indice: number, set: SetLiga): string | null {
  const nombre = `Set ${indice + 1}`
  if (!esPuntuacion(set.local) || !esPuntuacion(set.visitante)) return `${nombre}: indica los puntos de los dos equipos.`
  if (set.local === set.visitante) return `${nombre}: no puede terminar en empate.`
  const mayor = Math.max(set.local, set.visitante)
  const menor = Math.min(set.local, set.visitante)
  const objetivo = objetivoDelSet(reglas, indice)
  if (mayor < objetivo) return `${nombre}: se gana al llegar a ${objetivo} puntos.`
  if (mayor - menor < reglas.diferenciaMinima) return `${nombre}: hace falta una diferencia de ${reglas.diferenciaMinima} puntos.`
  if (mayor > objetivo && mayor - menor !== reglas.diferenciaMinima) {
    return `${nombre}: pasado el ${objetivo} se gana por ${reglas.diferenciaMinima} puntos de diferencia, ni más ni menos.`
  }
  return null
}

export type Marcador = { setsLocal: number; setsVisitante: number }

export type ResultadoValidacionMarcador = { ok: true; marcador: Marcador } | { ok: false; error: string }

/** Sets ganados por cada lado según los puntos de cada set (los empatados no cuentan). */
export function contarSets(sets: readonly SetLiga[]): Marcador {
  return {
    setsLocal: sets.filter((s) => s.local > s.visitante).length,
    setsVisitante: sets.filter((s) => s.visitante > s.local).length,
  }
}

/**
 * Marcador final: todos los sets terminados y válidos, un ganador que llega
 * a los sets necesarios (2-0 o 2-1 en un partido a 3) y ningún set después.
 */
export function validarMarcadorFinal(reglas: ReglasMarcador, sets: unknown): ResultadoValidacionMarcador {
  if (!Array.isArray(sets) || sets.length === 0) return { ok: false, error: 'Indica los puntos de los sets.' }
  if (sets.length > reglas.setsPartido) return { ok: false, error: `Un partido tiene como mucho ${reglas.setsPartido} sets.` }
  const paraGanar = setsParaGanar(reglas.setsPartido)
  let local = 0
  let visitante = 0
  for (const [i, set] of (sets as SetLiga[]).entries()) {
    if (local === paraGanar || visitante === paraGanar) return { ok: false, error: `Set ${i + 1}: el partido ya había terminado.` }
    const error = errorDeSet(reglas, i, set ?? { local: NaN, visitante: NaN })
    if (error) return { ok: false, error }
    if (set.local > set.visitante) local += 1
    else visitante += 1
  }
  if (local !== paraGanar && visitante !== paraGanar) {
    return { ok: false, error: `Para finalizar, un equipo tiene que ganar ${paraGanar} sets.` }
  }
  return { ok: true, marcador: { setsLocal: local, setsVisitante: visitante } }
}

/**
 * Marcador provisional de un partido en curso: sin exigir sets terminados
 * (el árbitro va anotando), solo puntos enteros y no más sets de los que
 * caben en el partido.
 */
export function validarMarcadorParcial(reglas: ReglasMarcador, sets: unknown): { ok: true; sets: SetLiga[] } | { ok: false; error: string } {
  if (!Array.isArray(sets)) return { ok: false, error: 'El marcador no es válido.' }
  if (sets.length > reglas.setsPartido) return { ok: false, error: `Un partido tiene como mucho ${reglas.setsPartido} sets.` }
  for (const [i, set] of (sets as SetLiga[]).entries()) {
    if (!set || !esPuntuacion(set.local) || !esPuntuacion(set.visitante)) return { ok: false, error: `Set ${i + 1}: indica los puntos de los dos equipos.` }
  }
  return { ok: true, sets: (sets as SetLiga[]).map((s) => ({ local: s.local, visitante: s.visitante })) }
}

/** Qué pasa con un no presentado, decide el organizador: anular el partido o darle 0-2 al ausente. */
export type DecisionNoPresentado = 'anular' | 'derrota'

/**
 * Sets de la derrota por incomparecencia: el ausente pierde cada set
 * 0 - objetivo (25-0, 25-0 en un partido a 3).
 */
export function setsDeIncomparecencia(reglas: ReglasMarcador, ausente: 'local' | 'visitante'): SetLiga[] {
  return Array.from({ length: setsParaGanar(reglas.setsPartido) }, (_, i) => {
    const objetivo = objetivoDelSet(reglas, i)
    return ausente === 'local' ? { local: 0, visitante: objetivo } : { local: objetivo, visitante: 0 }
  })
}
