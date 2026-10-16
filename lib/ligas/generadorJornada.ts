/**
 * Generador de enfrentamientos de una jornada de liga (feature #830). Función
 * pura (sin BD), determinista dada una semilla.
 *
 * Reglas: nunca un cruce ya jugado o programado (solo ida); preferencia por
 * clubes distintos; dos canchas en franjas sucesivas sin que un equipo esté en
 * las dos a la vez; mínima espera de cada equipo entre sus partidos. Si no se
 * puede dar a todos el número de partidos pedido, se devuelve lo mejor posible
 * y a quién le falta.
 */

export type EquipoJornada = {
  id: string
  /** Clave del club (para preferir cruces entre clubes distintos). */
  clubId: string
}

export type PartidoPropuesto = {
  localId: string
  visitanteId: string
  /** Franja (0 = primer partido de la jornada). */
  franja: number
  cancha: 1 | 2
}

export type EntradaGenerador = {
  equipos: EquipoJornada[]
  partidosPorEquipo: number
  /** Cruces ya jugados o programados en jornadas anteriores (cualquier orden). */
  yaCruzados: ReadonlyArray<readonly [string, string]>
  semilla: number
  /** Canchas del pabellón (2 por defecto; un pabellón del club puede tener una sola). */
  canchas?: 1 | 2
}

export type SalidaGenerador = {
  partidos: PartidoPropuesto[]
  /** Equipos con menos partidos de los pedidos y cuántos les faltan. */
  faltan: { equipoId: string; faltan: number }[]
}

type Cruce = readonly [string, string]

const INTENTOS = 40
const ITERACIONES_ORDEN = 600

export function claveCruce(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

/** PRNG mulberry32: misma semilla, misma secuencia. */
export function crearAleatorio(semilla: number): () => number {
  let estado = semilla >>> 0
  return () => {
    estado = (estado + 0x6d2b79f5) >>> 0
    let t = estado
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function barajar<T>(lista: T[], aleatorio: () => number): T[] {
  const copia = [...lista]
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(aleatorio() * (i + 1))
    ;[copia[i], copia[j]] = [copia[j], copia[i]]
  }
  return copia
}

/** Elige los cruces de la jornada: reparte `k` partidos a cada equipo mientras haya cruces libres. */
function elegirCruces(entrada: EntradaGenerador, aleatorio: () => number): Cruce[] {
  const { equipos, partidosPorEquipo: k } = entrada
  const club = new Map(equipos.map((e) => [e.id, e.clubId]))
  const usados = new Set(entrada.yaCruzados.map(([a, b]) => claveCruce(a, b)))
  const asignados = new Map(equipos.map((e) => [e.id, 0]))
  const cruces: Cruce[] = []

  for (;;) {
    const pendientes = barajar(
      equipos.filter((e) => (asignados.get(e.id) ?? 0) < k),
      aleatorio
    ).sort((a, b) => (asignados.get(a.id) ?? 0) - (asignados.get(b.id) ?? 0))
    let elegido: Cruce | null = null
    for (const equipo of pendientes) {
      const rivales = barajar(
        pendientes.filter((o) => o.id !== equipo.id && !usados.has(claveCruce(equipo.id, o.id))),
        aleatorio
      ).sort((a, b) => {
        const distintoA = club.get(a.id) !== club.get(equipo.id) ? 0 : 1
        const distintoB = club.get(b.id) !== club.get(equipo.id) ? 0 : 1
        if (distintoA !== distintoB) return distintoA - distintoB
        return (asignados.get(a.id) ?? 0) - (asignados.get(b.id) ?? 0)
      })
      if (rivales.length > 0) {
        elegido = [equipo.id, rivales[0].id]
        break
      }
    }
    if (!elegido) break
    usados.add(claveCruce(elegido[0], elegido[1]))
    asignados.set(elegido[0], (asignados.get(elegido[0]) ?? 0) + 1)
    asignados.set(elegido[1], (asignados.get(elegido[1]) ?? 0) + 1)
    cruces.push(elegido)
  }
  return cruces
}

/** Esperas totales (franjas vacías entre el primer y el último partido de cada equipo) + penalización por equipo repetido en una franja. */
function costeOrden(orden: Cruce[], canchas: 1 | 2): number {
  const franjas = new Map<string, number[]>()
  let penalizacion = 0
  orden.forEach(([a, b], posicion) => {
    const franja = Math.floor(posicion / canchas)
    for (const id of [a, b]) {
      const lista = franjas.get(id) ?? []
      if (lista.includes(franja)) penalizacion += 1000
      lista.push(franja)
      franjas.set(id, lista)
    }
  })
  let espera = 0
  for (const lista of franjas.values()) {
    espera += Math.max(...lista) - Math.min(...lista) + 1 - lista.length
  }
  return penalizacion + espera
}

/** Ordena los cruces en franjas de dos canchas minimizando la espera (búsqueda local con semilla). */
function ordenarCruces(cruces: Cruce[], canchas: 1 | 2, aleatorio: () => number): { orden: Cruce[]; coste: number } {
  let orden = barajar(cruces, aleatorio)
  let coste = costeOrden(orden, canchas)
  for (let i = 0; i < ITERACIONES_ORDEN && cruces.length > 1; i++) {
    const a = Math.floor(aleatorio() * orden.length)
    const b = Math.floor(aleatorio() * orden.length)
    if (a === b) continue
    const candidato = [...orden]
    ;[candidato[a], candidato[b]] = [candidato[b], candidato[a]]
    const costeCandidato = costeOrden(candidato, canchas)
    if (costeCandidato <= coste) {
      orden = candidato
      coste = costeCandidato
    }
  }
  return { orden, coste }
}

export function generarJornada(entrada: EntradaGenerador): SalidaGenerador {
  const { equipos, partidosPorEquipo: k } = entrada
  if (equipos.length < 2 || k < 1) {
    return { partidos: [], faltan: equipos.map((e) => ({ equipoId: e.id, faltan: Math.max(k, 0) })) }
  }
  const club = new Map(equipos.map((e) => [e.id, e.clubId]))
  const canchas = entrada.canchas ?? 2
  const aleatorio = crearAleatorio(entrada.semilla)

  let mejor: { orden: Cruce[]; clave: [number, number, number, number] } | null = null
  for (let intento = 0; intento < INTENTOS; intento++) {
    const cruces = elegirCruces(entrada, aleatorio)
    const { orden, coste } = ordenarCruces(cruces, canchas, aleatorio)
    const conteo = new Map<string, number>()
    for (const [a, b] of orden) {
      conteo.set(a, (conteo.get(a) ?? 0) + 1)
      conteo.set(b, (conteo.get(b) ?? 0) + 1)
    }
    const faltantes = equipos.reduce((suma, e) => suma + Math.max(0, k - (conteo.get(e.id) ?? 0)), 0)
    const mismoClub = orden.filter(([a, b]) => club.get(a) === club.get(b)).length
    // Primero que no falten partidos, luego clubes distintos, luego conflictos y espera.
    const clave: [number, number, number, number] = [faltantes, mismoClub, coste >= 1000 ? coste : 0, coste]
    if (!mejor || compararClaves(clave, mejor.clave) < 0) mejor = { orden, clave }
  }

  const orden = mejor?.orden ?? []
  const conteo = new Map<string, number>()
  const partidos: PartidoPropuesto[] = orden.map(([localId, visitanteId], posicion) => {
    conteo.set(localId, (conteo.get(localId) ?? 0) + 1)
    conteo.set(visitanteId, (conteo.get(visitanteId) ?? 0) + 1)
    return { localId, visitanteId, franja: Math.floor(posicion / canchas), cancha: posicion % canchas === 0 ? 1 : 2 }
  })
  const faltan = equipos
    .map((e) => ({ equipoId: e.id, faltan: Math.max(0, k - (conteo.get(e.id) ?? 0)) }))
    .filter((f) => f.faltan > 0)
  return { partidos, faltan }
}

function compararClaves(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]
  return 0
}
