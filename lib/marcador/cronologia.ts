/**
 * El resultado y la cronología que Rotamos guarda de un partido anotado en el
 * marcador en directo (feature #1110), con las palabras de Rotamos. Sin datos
 * de personas: ni quién anotó ni dorsales. Puro: lo usan el servidor, que lo
 * guarda, y el modal, que lo pinta.
 */

type Tanteo = { local: number; visitante: number }

export type EventoCronologia = Tanteo & {
  tipo: 'inicio_set' | 'punto' | 'tiempo_muerto' | 'cambio_saque' | 'correccion' | 'fin_set'
  set: number
  /** Quien anota, pide el tiempo muerto o saca; falta en una corrección y en el final del set. */
  equipo?: 'local' | 'visitante'
  /** Hora real, ISO. */
  en: string
  /** El punto fue por fallo de saque del rival. */
  falloSaque?: true
}

/** Puntos de cada set terminado, desde el 1; `null` si se jugó antes de anotar y no se saben. */
export type PuntosSets = (Tanteo | null)[]

/** Desde dónde se anotó, si el partido ya había comenzado. */
export type InicioMarcador = Tanteo & { set: number }

export type DetalleMarcador = {
  setsLocal: number
  setsVisitante: number
  puntosSets: PuntosSets
  inicio: InicioMarcador | null
  cronologia: EventoCronologia[]
}

/** Lo que se ve en «Ver cronología». */
export type CronologiaPartido = DetalleMarcadorVisible & { localNombre: string; visitanteNombre: string }

type DetalleMarcadorVisible = Omit<DetalleMarcador, 'setsLocal' | 'setsVisitante'> & {
  terminado: boolean
  /** Sets ganados; `null` si no se terminó de anotar. */
  setsLocal: number | null
  setsVisitante: number | null
  /** El resultado oficial (o puesto a mano) no es el que se anotó. */
  otroResultado: boolean
}

/** Un set como lo pinta `SetDelActa`. */
export type SetCronologia = {
  /** `null`: se jugó antes de empezar a anotar y no se saben sus puntos. */
  local: number | null
  visitante: number | null
  inicioEn: string | null
  finEn: string | null
  puntos: { tipo: 'punto' | 'correccion'; local: number; visitante: number; en: string; irregular: false }[]
  irregular: false
  tiemposMuertos: { equipo: 'local' | 'visitante'; en: string }[]
  /** Tanteo con el que se empezó a anotar, si el set ya estaba en juego. */
  desde?: Tanteo
}

const SIN_DATOS: SetCronologia = { local: null, visitante: null, inicioEn: null, finEn: null, puntos: [], irregular: false, tiemposMuertos: [] }

/** Los sets del partido, cada uno con sus puntos, sus tiempos muertos y sus horas. */
export function setsDeCronologia({ puntosSets, inicio, cronologia }: Pick<DetalleMarcador, 'puntosSets' | 'inicio' | 'cronologia'>): SetCronologia[] {
  const total = Math.max(puntosSets.length, ...cronologia.map((e) => e.set), 0)
  return Array.from({ length: total }, (_, i) => {
    const eventos = cronologia.filter((e) => e.set === i + 1)
    const final = puntosSets[i] ?? eventos.at(-1)
    if (!final) return SIN_DATOS
    const empezado = inicio?.set === i + 1 && inicio.local + inicio.visitante > 0
    return {
      local: final.local,
      visitante: final.visitante,
      // De un set que ya se estaba jugando no se sabe a qué hora empezó.
      inicioEn: empezado ? null : (eventos.find((e) => e.tipo === 'inicio_set')?.en ?? null),
      finEn: eventos.findLast((e) => e.tipo === 'fin_set')?.en ?? null,
      puntos: eventos
        .filter((e) => e.tipo === 'punto' || e.tipo === 'correccion')
        .map((e) => ({ tipo: e.tipo as 'punto' | 'correccion', local: e.local, visitante: e.visitante, en: e.en, irregular: false as const })),
      irregular: false,
      tiemposMuertos: eventos.flatMap((e) => (e.tipo === 'tiempo_muerto' && e.equipo ? [{ equipo: e.equipo, en: e.en }] : [])),
      ...(empezado ? { desde: { local: inicio.local, visitante: inicio.visitante } } : {}),
    }
  })
}

/** `true` si el oficial no es el anotado: otros sets o, si se saben los de los dos, otros puntos. */
export function esOtroResultado(anotado: Tanteo & { puntosSets: PuntosSets }, oficial: Tanteo & { puntosSets: Tanteo[] | null }): boolean {
  if (anotado.local !== oficial.local || anotado.visitante !== oficial.visitante) return true
  return (oficial.puntosSets ?? []).some((set, i) => {
    const mio = anotado.puntosSets[i]
    return !!mio && (mio.local !== set.local || mio.visitante !== set.visitante)
  })
}
