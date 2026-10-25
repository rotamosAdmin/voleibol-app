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

/**
 * Cómo se anotó un cambio de puntos (feature #876): `paso` con el + o el −
 * (de uno en uno) o `manual` escribiendo el valor. El servidor decide qué
 * queda en el acta: solo un paso de ±1 en un equipo cuenta como punto.
 */
export type OrigenCambioPuntos = 'paso' | 'manual'

/** Anotación de la evolución de un set en el acta: un punto, la corrección de uno o puntos escritos a mano. */
export type TipoAnotacionPuntos = 'punto' | 'correccion' | 'manual'

/**
 * Quién puede hacer cada cambio de estado: el árbitro solo lleva el partido,
 * el organizador (admin/DT) además lo anula y el administrador, además,
 * corrige un finalizado (feature #1019).
 */
export type Actor = 'arbitro' | 'organizador' | 'administrador'

/** Cambios de estado posibles desde cada estado (los dos actores, ver `puedeCambiarEstado`). */
const TRANSICIONES: Record<EstadoPartidoLiga, readonly EstadoPartidoLiga[]> = {
  pendiente: ['en_curso', 'no_jugado'],
  en_curso: ['pendiente', 'finalizado', 'no_jugado'],
  // Para corregir un finalizado hay que volver a ponerlo en curso primero (solo el administrador).
  finalizado: ['en_curso'],
  // Reabrir un anulado (si su cruce y su franja siguen libres).
  no_jugado: ['pendiente'],
}

/** Estados a los que solo llega el organizador (decide qué pasa con un no presentado). */
const SOLO_ORGANIZADOR: ReadonlySet<EstadoPartidoLiga> = new Set(['no_jugado'])

export function puedeCambiarEstado(desde: EstadoPartidoLiga, hasta: EstadoPartidoLiga, actor: Actor): boolean {
  if (!TRANSICIONES[desde].includes(hasta)) return false
  if (actor === 'arbitro' && (SOLO_ORGANIZADOR.has(hasta) || desde === 'no_jugado')) return false
  // Un finalizado no cambia (feature #1019): solo lo reabre el administrador, tras confirmarlo.
  if (desde === 'finalizado' && actor !== 'administrador') return false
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

/** Error duro del set: puntos que no son enteros o un empate. Ni con aviso aceptado se puede anotar. */
function errorDuroDeSet(indice: number, set: SetLiga): string | null {
  const nombre = `Set ${indice + 1}`
  if (!esPuntuacion(set.local) || !esPuntuacion(set.visitante)) return `${nombre}: indica los puntos de los dos equipos.`
  if (set.local === set.visitante) return `${nombre}: no puede terminar en empate.`
  return null
}

/**
 * Error de reglas del set `indice` (feature #876): un set terminado gana
 * quien llega al objetivo con la diferencia mínima, y pasado el objetivo gana
 * exactamente por esa diferencia (26-24, no 27-24). Un set que lo incumple es
 * «irregular»: el árbitro solo puede anotarlo aceptando el aviso.
 */
export function errorDeReglasDelSet(reglas: ReglasMarcador, indice: number, set: SetLiga): string | null {
  const nombre = `Set ${indice + 1}`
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

/** Error del set `indice` si no es un set terminado válido, o `null`. */
export function errorDeSet(reglas: ReglasMarcador, indice: number, set: SetLiga): string | null {
  return errorDuroDeSet(indice, set) ?? errorDeReglasDelSet(reglas, indice, set)
}

/**
 * Aviso de puntos irregulares al anotar un cambio en el set `indice` (feature
 * #876), o `null` si es regular. Es irregular llegar a un marcador que no se
 * puede dar jugando (27-20 en un set a 25 con diferencia de 2) y, solo al
 * sumar con el + (`paso`), sumar un punto a un set que ya estaba terminado
 * (25-20 → 25-21). Escribir un marcador a mano solo se juzga por el resultado.
 */
export function avisoCambioPuntos(reglas: ReglasMarcador, indice: number, antes: SetLiga, despues: SetLiga, origen: OrigenCambioPuntos): string | null {
  if (!esPuntuacion(despues.local) || !esPuntuacion(despues.visitante)) return null
  const nombre = `Set ${indice + 1}`
  const mayor = Math.max(despues.local, despues.visitante)
  const menor = Math.min(despues.local, despues.visitante)
  const objetivo = objetivoDelSet(reglas, indice)
  if (mayor > objetivo && mayor - menor > reglas.diferenciaMinima) {
    return `${nombre}: ${despues.local}-${despues.visitante} no se puede dar jugando; pasado el ${objetivo} se gana por ${reglas.diferenciaMinima} puntos de diferencia.`
  }
  const suma = despues.local > antes.local || despues.visitante > antes.visitante
  if (origen === 'paso' && suma && errorDeSet(reglas, indice, antes) === null) {
    return `${nombre}: ya estaba terminado con ${antes.local}-${antes.visitante}.`
  }
  return null
}

/** Texto del aviso que ve el árbitro antes de aceptar puntos irregulares. */
export const AVISO_PUNTOS_IRREGULARES = 'Los puntos que vas a introducir si sigues adelante son irregulares, y se reflejará así en el acta.'

/**
 * Sets terminados de una lista de sets anotados: todos menos el último, que
 * está en juego mientras no cumpla las reglas (10-8 todavía no cuenta).
 */
export function setsTerminados(reglas: ReglasMarcador, sets: readonly SetLiga[]): SetLiga[] {
  return sets.filter((set, i) => i < sets.length - 1 || errorDeSet(reglas, i, set) === null)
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

/** Error del set: con el aviso aceptado solo cuentan los errores duros; las reglas del torneo se pueden incumplir. */
function errorDeSetSegunAviso(reglas: ReglasMarcador, indice: number, set: SetLiga, aceptaIrregular: boolean): string | null {
  return aceptaIrregular ? errorDuroDeSet(indice, set) : errorDeSet(reglas, indice, set)
}

/**
 * Marcador final: todos los sets terminados (válidos, o irregulares con el aviso aceptado), un ganador que llega
 * a los sets necesarios (2-0 o 2-1 en un partido a 3) y ningún set después.
 */
export function validarMarcadorFinal(reglas: ReglasMarcador, sets: unknown, aceptaIrregular = false): ResultadoValidacionMarcador {
  if (!Array.isArray(sets) || sets.length === 0) return { ok: false, error: 'Indica los puntos de los sets.' }
  if (sets.length > reglas.setsPartido) return { ok: false, error: `Un partido tiene como mucho ${reglas.setsPartido} sets.` }
  const paraGanar = setsParaGanar(reglas.setsPartido)
  let local = 0
  let visitante = 0
  for (const [i, set] of (sets as SetLiga[]).entries()) {
    if (local === paraGanar || visitante === paraGanar) return { ok: false, error: `Set ${i + 1}: el partido ya había terminado.` }
    const error = errorDeSetSegunAviso(reglas, i, set ?? { local: NaN, visitante: NaN }, aceptaIrregular)
    if (error) return { ok: false, error }
    if (set.local > set.visitante) local += 1
    else visitante += 1
  }
  if (local !== paraGanar && visitante !== paraGanar) {
    return { ok: false, error: `Para finalizar, un equipo tiene que ganar ${paraGanar} sets.` }
  }
  return { ok: true, marcador: { setsLocal: local, setsVisitante: visitante } }
}

/** ¿Ha ganado alguien el partido? Cuenta los sets terminados (un 10-8 en juego no cuenta). */
export function partidoDecidido(reglas: ReglasMarcador, sets: readonly SetLiga[]): boolean {
  const { setsLocal, setsVisitante } = contarSets(setsTerminados(reglas, sets))
  const paraGanar = setsParaGanar(reglas.setsPartido)
  return setsLocal >= paraGanar || setsVisitante >= paraGanar
}

/**
 * «Finalizar set» (feature #876): todos los sets anotados hasta el actual
 * (el último) están terminados y son válidos, y ninguno viene después de que
 * el partido ya estuviera decidido. `decidido` indica que con este set ya hay
 * ganador: en vez de abrir otro set se ofrece terminar el partido.
 */
export function validarFinalizarSet(reglas: ReglasMarcador, sets: unknown, aceptaIrregular = false): { ok: true; decidido: boolean } | { ok: false; error: string } {
  const parcial = validarMarcadorParcial(reglas, sets)
  if (!parcial.ok) return parcial
  if (parcial.sets.length === 0) return { ok: false, error: 'Indica los puntos del set.' }
  const paraGanar = setsParaGanar(reglas.setsPartido)
  let local = 0
  let visitante = 0
  for (const [i, set] of parcial.sets.entries()) {
    if (local === paraGanar || visitante === paraGanar) return { ok: false, error: `Set ${i + 1}: el partido ya había terminado.` }
    const error = errorDeSetSegunAviso(reglas, i, set, aceptaIrregular)
    if (error) return { ok: false, error }
    if (set.local > set.visitante) local += 1
    else visitante += 1
  }
  return { ok: true, decidido: local === paraGanar || visitante === paraGanar }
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

/** Lado del partido: el local o el visitante. */
export type EquipoLiga = 'local' | 'visitante'

/**
 * Tiempo muerto pedido (feature #1019): el set (1 = primero) y el equipo que
 * lo pide. Ninguna persona: lo pide el equipo, y quién lo marca no se guarda.
 */
export type TiempoMuertoLiga = { set: number; equipo: EquipoLiga }

/** Tiempos muertos que ha pedido `equipo` en el set `set` (1 = primero). */
export function tiemposMuertosDe(tiemposMuertos: readonly TiempoMuertoLiga[], set: number, equipo: EquipoLiga): number {
  return tiemposMuertos.filter((t) => t.set === set && t.equipo === equipo).length
}

/** Error al pedir otro tiempo muerto si el equipo ya ha gastado los `maximo` del set (regla de la edición), o `null`. */
export function errorTiempoMuerto(maximo: number, usados: number): string | null {
  if (usados < maximo) return null
  if (maximo === 0) return 'Esta liga no admite tiempos muertos.'
  return `Cada equipo puede pedir como mucho ${maximo} ${maximo === 1 ? 'tiempo muerto' : 'tiempos muertos'} por set.`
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
