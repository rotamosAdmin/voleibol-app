import type { FilaClasificacion } from '@/lib/competiciones/obtenerClasificaciones'

// Clasificación de una edición de liga (feature #832, analysis #826). Función
// pura, sin base de datos ni dependencias de servidor: la reutilizan la
// pestaña Clasificación, el adaptador (#833) y la API (#834).
//
// Puntuación: el ganador de un partido «normal» se lleva 3 puntos y el
// perdedor 0; si el partido llega al último set (el perdedor ganó un set
// menos que el ganador, con más de un set para ganar: 2-1 en un partido a 3
// sets, 3-2 en uno a 5) el ganador se lleva 2 y el perdedor 1.
//
// Orden: puntos y, en empate, por este orden: victorias − derrotas, sets a
// favor − en contra, puntos a favor − en contra, victorias de 3 puntos −
// victorias de 2, enfrentamiento directo (solo si el empate es entre 2 y se
// han enfrentado) y, por último, el sorteo que el organizador fijó a mano
// (solo se aplica mientras persista exactamente ese mismo empate). Sin
// sorteo, los empatados comparten posición y se marcan `empatePendiente`.

/** Un partido finalizado (los demás estados no cuentan; el llamante filtra). */
export type PartidoClasificacion = {
  localId: string
  visitanteId: string
  /** Sets ganados por cada lado. */
  setsLocal: number
  setsVisitante: number
  /** Puntos de cada set anotado, desde el local. */
  sets: { local: number; visitante: number }[]
}

/** Orden fijado a mano para un empate: los participantes empatados, de primero a último. */
export type SorteoClasificacion = { orden: string[] }

export type FilaClasificacionLiga = {
  participanteId: string
  /** Empatados sin resolver comparten posición (la del primero del grupo). */
  posicion: number
  /** Empate que solo el sorteo puede resolver y que todavía no se ha fijado. */
  empatePendiente: boolean
  puntos: number
  jugados: number
  ganados: number
  perdidos: number
  /** Ganados que dan 3 puntos. */
  ganados3: number
  /** Ganados que dan 2 puntos. */
  ganados2: number
  /** Perdidos que dan 1 punto. */
  perdidos1: number
  /** Perdidos que dan 0 puntos. */
  perdidos0: number
  setsFavor: number
  setsContra: number
  puntosFavor: number
  puntosContra: number
}

type Acumulado = Omit<FilaClasificacionLiga, 'posicion' | 'empatePendiente'>

function vacio(participanteId: string): Acumulado {
  return {
    participanteId,
    puntos: 0,
    jugados: 0,
    ganados: 0,
    perdidos: 0,
    ganados3: 0,
    ganados2: 0,
    perdidos1: 0,
    perdidos0: 0,
    setsFavor: 0,
    setsContra: 0,
    puntosFavor: 0,
    puntosContra: 0,
  }
}

/** Criterios 1-4 tras los puntos: cada uno, mayor es mejor. */
const CRITERIOS: ((f: Acumulado) => number)[] = [
  (f) => f.ganados - f.perdidos,
  (f) => f.setsFavor - f.setsContra,
  (f) => f.puntosFavor - f.puntosContra,
  (f) => f.ganados3 - f.ganados2,
]

/** Parte `grupo` en subgrupos de igual valor, de mayor a menor. */
function partir<T>(grupo: T[], valor: (x: T) => number): T[][] {
  const ordenado = [...grupo].sort((a, b) => valor(b) - valor(a))
  const partes: T[][] = []
  for (const x of ordenado) {
    const ultima = partes[partes.length - 1]
    if (ultima && valor(ultima[0]) === valor(x)) ultima.push(x)
    else partes.push([x])
  }
  return partes
}

function acumular(participantesIds: string[], partidos: PartidoClasificacion[]): Map<string, Acumulado> {
  const mapa = new Map(participantesIds.map((id) => [id, vacio(id)]))
  for (const p of partidos) {
    const local = mapa.get(p.localId)
    const visitante = mapa.get(p.visitanteId)
    if (!local || !visitante || p.setsLocal === p.setsVisitante) continue
    const puntosLocal = p.sets.reduce((s, x) => s + x.local, 0)
    const puntosVisitante = p.sets.reduce((s, x) => s + x.visitante, 0)
    const [ganador, perdedor] = p.setsLocal > p.setsVisitante ? [local, visitante] : [visitante, local]
    const setsGanador = Math.max(p.setsLocal, p.setsVisitante)
    const setsPerdedor = Math.min(p.setsLocal, p.setsVisitante)
    // Se decide en el último set posible: 2-1 (a 3 sets) o 3-2 (a 5).
    const ajustado = setsGanador > 1 && setsPerdedor === setsGanador - 1

    local.jugados++
    visitante.jugados++
    local.setsFavor += p.setsLocal
    local.setsContra += p.setsVisitante
    visitante.setsFavor += p.setsVisitante
    visitante.setsContra += p.setsLocal
    local.puntosFavor += puntosLocal
    local.puntosContra += puntosVisitante
    visitante.puntosFavor += puntosVisitante
    visitante.puntosContra += puntosLocal

    ganador.ganados++
    perdedor.perdidos++
    if (ajustado) {
      ganador.ganados2++
      ganador.puntos += 2
      perdedor.perdidos1++
      perdedor.puntos += 1
    } else {
      ganador.ganados3++
      ganador.puntos += 3
      perdedor.perdidos0++
    }
  }
  return mapa
}

/**
 * Ganador del enfrentamiento directo entre `a` y `b` (el que más partidos
 * gana entre ellos), o `null` si no se han enfrentado o van igualados.
 */
function ganadorDirecto(a: string, b: string, partidos: PartidoClasificacion[]): string | null {
  let victoriasA = 0
  let victoriasB = 0
  for (const p of partidos) {
    const entreEllos = (p.localId === a && p.visitanteId === b) || (p.localId === b && p.visitanteId === a)
    if (!entreEllos || p.setsLocal === p.setsVisitante) continue
    const ganadorId = p.setsLocal > p.setsVisitante ? p.localId : p.visitanteId
    if (ganadorId === a) victoriasA++
    else victoriasB++
  }
  if (victoriasA === victoriasB) return null
  return victoriasA > victoriasB ? a : b
}

/** El sorteo que cubre exactamente a `grupo` (mismo conjunto de participantes), si lo hay. */
function sorteoDelGrupo(grupo: Acumulado[], sorteos: SorteoClasificacion[]): string[] | null {
  const ids = new Set(grupo.map((f) => f.participanteId))
  const sorteo = sorteos.find((s) => s.orden.length === ids.size && s.orden.every((id) => ids.has(id)))
  return sorteo ? sorteo.orden : null
}

/** Ordena un grupo con los mismos puntos: criterios 1-4, directo (solo 2) y sorteo. */
function ordenarEmpatados(
  grupo: Acumulado[],
  partidos: PartidoClasificacion[],
  sorteos: SorteoClasificacion[]
): { fila: Acumulado; pendiente: boolean }[][] {
  let grupos = [grupo]
  for (const criterio of CRITERIOS) {
    grupos = grupos.flatMap((g) => (g.length > 1 ? partir(g, criterio) : [g]))
  }
  return grupos.flatMap((g): { fila: Acumulado; pendiente: boolean }[][] => {
    if (g.length === 1) return [[{ fila: g[0], pendiente: false }]]
    if (g.length === 2) {
      const ganador = ganadorDirecto(g[0].participanteId, g[1].participanteId, partidos)
      if (ganador) {
        const primero = g.find((f) => f.participanteId === ganador)!
        const segundo = g.find((f) => f.participanteId !== ganador)!
        return [[{ fila: primero, pendiente: false }], [{ fila: segundo, pendiente: false }]]
      }
    }
    const orden = sorteoDelGrupo(g, sorteos)
    if (orden) {
      return orden.map((id) => [{ fila: g.find((f) => f.participanteId === id)!, pendiente: false }])
    }
    // Sin partidos jugados no hay empate que resolver (inicio de edición).
    const pendiente = g.some((f) => f.jugados > 0)
    return [g.map((fila) => ({ fila, pendiente }))]
  })
}

/**
 * Clasificación de la edición. `participantesIds` fija quién aparece (también
 * los que aún no han jugado); `partidos` son solo los finalizados.
 */
export function calcularClasificacion(
  participantesIds: string[],
  partidos: PartidoClasificacion[],
  sorteos: SorteoClasificacion[] = []
): FilaClasificacionLiga[] {
  const acumulados = [...acumular(participantesIds, partidos).values()]
  const porPuntos = partir(acumulados, (f) => f.puntos)

  const filas: FilaClasificacionLiga[] = []
  let siguiente = 1
  for (const grupoPuntos of porPuntos) {
    for (const bloque of ordenarEmpatados(grupoPuntos, partidos, sorteos)) {
      for (const { fila, pendiente } of bloque) {
        filas.push({ ...fila, posicion: siguiente, empatePendiente: pendiente })
      }
      siguiente += bloque.length
    }
  }
  return filas
}

/** Grupos de empate pendiente de sorteo (por posición compartida), para ofrecer «Fijar sorteo». */
export function empatesPendientes<T extends FilaClasificacionLiga>(filas: T[]): T[][] {
  const grupos = new Map<number, T[]>()
  for (const f of filas) {
    if (!f.empatePendiente) continue
    grupos.set(f.posicion, [...(grupos.get(f.posicion) ?? []), f])
  }
  return [...grupos.values()]
}

/** Orden de un sorteo bien formado: 2 o más participantes distintos. */
export function sorteoValido(orden: string[]): boolean {
  return orden.length >= 2 && new Set(orden).size === orden.length
}

/**
 * Fila de la tabla compartida de clasificación (`TablaClasificacionCompacta`):
 * mismas columnas que la de las federaciones. Sin escudo (`clubIdExterno`
 * nulo) y con el id del participante como `equipoId`.
 */
export function aFilaClasificacion(fila: FilaClasificacionLiga, nombre: string): FilaClasificacion {
  return {
    equipoNombre: nombre,
    equipoId: fila.participanteId,
    posicion: fila.posicion,
    puntos: fila.puntos,
    partidosJugados: fila.jugados,
    partidosGanados: fila.ganados,
    partidosPerdidos: fila.perdidos,
    clubIdExterno: null,
    proveedorCode: null,
    partidosGanados3: fila.ganados3,
    partidosGanados2: fila.ganados2,
    partidosPerdidos1: fila.perdidos1,
    partidosPerdidos0: fila.perdidos0,
    setsFavor: fila.setsFavor,
    setsContra: fila.setsContra,
    puntosFavor: fila.puntosFavor,
    puntosContra: fila.puntosContra,
  }
}

/** Marcadores en los que el ganador gana sin llegar al último set, o `[ganados, perdidos]` al límite. */
function marcadores(ganador: number, perdedores: number[], invertido: boolean): string {
  return perdedores.map((p) => (invertido ? `${p}-${ganador}` : `${ganador}-${p}`)).join(' o ')
}

/**
 * Significado de las columnas G3/G2/P1/P0 de la leyenda según los sets que
 * se juegan: a 3 sets, 2-0 / 2-1 / 1-2 / 0-2; a 5, 3-0 o 3-1 / 3-2 / 2-3 /
 * 0-3 o 1-3 (la puntuación de `calcularClasificacion`).
 */
export function significadosColumnasLiga(setsPartido: number): Record<string, string> {
  const g = Math.floor(setsPartido / 2) + 1
  const holgados = Array.from({ length: Math.max(g - 1, 1) }, (_, i) => i)
  if (g === 1) {
    return {
      g3: 'Ganados (3 puntos)',
      g2: 'Ganados por la mínima (2 puntos)',
      p1: 'Perdidos por la mínima (1 punto)',
      p0: 'Perdidos (0 puntos)',
    }
  }
  return {
    g3: `Ganados ${marcadores(g, holgados, false)} (3 puntos)`,
    g2: `Ganados ${g}-${g - 1} (2 puntos)`,
    p1: `Perdidos ${g - 1}-${g} (1 punto)`,
    p0: `Perdidos ${marcadores(g, holgados, true)} (0 puntos)`,
  }
}
