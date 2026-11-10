import { calcularClasificacion, type PartidoClasificacion } from '@/lib/ligas/clasificacion'
import { normalizarNombreEquipo } from '@/lib/competiciones/filaRivalClasificacion'
import type { FilaClasificacion } from '@/lib/competiciones/obtenerClasificaciones'
import { partidoFinalizadoConMarcador, type PartidoCompeticion } from '@/lib/partidos/resultadosCompeticion'

/**
 * Información de un equipo en una competición de la temporada en curso
 * (feature #1066): resumen, racha, evolución jornada a jornada, resultados,
 * balance local/visitante y próximos partidos. Función pura sobre la
 * clasificación oficial y los partidos de toda la competición
 * (`partidos_competicion`, feature #868): la usan las páginas de la app y,
 * con la misma lógica, cualquier vista que reciba esos datos.
 */

/** Partidos de la racha reciente. */
export const PARTIDOS_RACHA = 5

export type ResultadoEquipo = {
  id: string
  jornada: string | null
  fechaHora: string
  esLocal: boolean
  rival: string
  rivalClubIdExterno: string | null
  setsFavor: number
  setsContra: number
  /** Puntos de cada set, de nuestro equipo primero. */
  detalleSets: { favor: number; contra: number }[] | null
}

export type ProximoPartidoEquipo = {
  id: string
  jornada: string | null
  fechaHora: string
  fechaPorConfirmar: boolean
  esLocal: boolean
  rival: string
  rivalClubIdExterno: string | null
}

export type PuntoEvolucion = {
  jornada: string
  /** Puntos acumulados tras esa jornada. */
  puntos: number
  /** Posición tras esa jornada (orientativa: el desempate oficial puede diferir). */
  posicion: number
  /** Equipos en la clasificación recalculada. */
  totalEquipos: number
}

export type BalanceSede = {
  jugados: number
  ganados: number
  perdidos: number
  setsFavor: number
  setsContra: number
}

export type InformacionEquipo = {
  /** Resultados disputados, el más reciente primero. */
  resultados: ResultadoEquipo[]
  /** `true` = victoria, del más reciente al más antiguo, `PARTIDOS_RACHA` como máximo. */
  racha: boolean[]
  /** Del más antiguo al más reciente; vacío si no se pudo recalcular. */
  evolucion: PuntoEvolucion[]
  /**
   * Puntos recalculados al final de la evolución frente a los de la
   * clasificación oficial (`null` si falta alguno): si difieren (sanciones,
   * resultados añadidos a mano) se avisa debajo del gráfico.
   */
  coincideConOficial: boolean | null
  local: BalanceSede
  visitante: BalanceSede
  /** Los pendientes, el más próximo primero. */
  proximos: ProximoPartidoEquipo[]
}

type Clave = { nombre: string; clubIdExterno: string | null }

/** Clave con la que se cuenta a un equipo en la clasificación recalculada: su nombre normalizado. */
function claveDe(nombre: string): string {
  return normalizarNombreEquipo(nombre)
}

/**
 * Clave de nuestro equipo entre los participantes de los partidos: su nombre
 * o, si no coincide (abreviaturas, sufijos), el id de club cuando ese club
 * tiene un único equipo en la competición (misma regla que `buscarFilaEquipo`).
 */
export function claveDelEquipo(propio: Clave, partidos: PartidoCompeticion[]): string | null {
  const equipos = new Map<string, string | null>()
  for (const p of partidos) {
    for (const e of [p.local, p.visitante]) equipos.set(claveDe(e.nombre), e.clubIdExterno)
  }
  const porNombre = claveDe(propio.nombre)
  if (equipos.has(porNombre)) return porNombre
  if (!propio.clubIdExterno) return null
  const delClub = [...equipos].filter(([, club]) => club === propio.clubIdExterno)
  return delClub.length === 1 ? delClub[0][0] : null
}

function porFecha(a: { fechaHora: string }, b: { fechaHora: string }): number {
  return new Date(a.fechaHora).getTime() - new Date(b.fechaHora).getTime()
}

function sedeVacia(): BalanceSede {
  return { jugados: 0, ganados: 0, perdidos: 0, setsFavor: 0, setsContra: 0 }
}

/** Orden de las jornadas: numérico si lo es; si no, por la fecha del primer partido. */
function ordenarJornadas(jornadas: Map<string, number>): string[] {
  return [...jornadas.entries()]
    .sort(([ja, fa], [jb, fb]) => {
      const na = Number(ja)
      const nb = Number(jb)
      if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb
      return fa - fb
    })
    .map(([j]) => j)
}

/** Resultados de nuestro equipo y los partidos pendientes, ya vistos desde él. */
function partidosDelEquipo(clave: string, partidos: PartidoCompeticion[]) {
  const resultados: ResultadoEquipo[] = []
  const proximos: ProximoPartidoEquipo[] = []
  for (const p of [...partidos].sort(porFecha)) {
    const esLocal = claveDe(p.local.nombre) === clave
    if (!esLocal && claveDe(p.visitante.nombre) !== clave) continue
    const contrario = esLocal ? p.visitante : p.local
    if (partidoFinalizadoConMarcador(p) && !p.fechaPorConfirmar) {
      resultados.push({
        id: p.id,
        jornada: p.jornada,
        fechaHora: p.fechaHora,
        esLocal,
        rival: contrario.nombre,
        rivalClubIdExterno: contrario.clubIdExterno,
        setsFavor: (esLocal ? p.setsLocal : p.setsVisitante)!,
        setsContra: (esLocal ? p.setsVisitante : p.setsLocal)!,
        detalleSets: p.detalleSets?.map((s) => (esLocal ? { favor: s.local, contra: s.visitante } : { favor: s.visitante, contra: s.local })) ?? null,
      })
    } else if (p.estado !== 'finalizado' && p.estado !== 'cancelado') {
      proximos.push({
        id: p.id,
        jornada: p.jornada,
        fechaHora: p.fechaHora,
        fechaPorConfirmar: p.fechaPorConfirmar,
        esLocal,
        rival: contrario.nombre,
        rivalClubIdExterno: contrario.clubIdExterno,
      })
    }
  }
  return { resultados, proximos }
}

/** Posición y puntos de nuestro equipo tras cada jornada con algún partido disputado. */
function evolucionPorJornada(clave: string, partidos: PartidoCompeticion[]): PuntoEvolucion[] {
  const jugados = partidos.filter((p) => partidoFinalizadoConMarcador(p) && !p.fechaPorConfirmar && p.jornada?.trim())
  const primeraFecha = new Map<string, number>()
  for (const p of jugados) {
    const j = p.jornada!.trim()
    const t = new Date(p.fechaHora).getTime()
    primeraFecha.set(j, Math.min(primeraFecha.get(j) ?? t, t))
  }
  const participantes = [...new Set(partidos.flatMap((p) => [claveDe(p.local.nombre), claveDe(p.visitante.nombre)]))]
  if (!participantes.includes(clave)) return []

  const aClasificacion = (p: PartidoCompeticion): PartidoClasificacion => ({
    localId: claveDe(p.local.nombre),
    visitanteId: claveDe(p.visitante.nombre),
    setsLocal: p.setsLocal!,
    setsVisitante: p.setsVisitante!,
    sets: p.detalleSets ?? [],
  })

  const orden = ordenarJornadas(primeraFecha)
  return orden.map((jornada, i) => {
    const hasta = new Set(orden.slice(0, i + 1))
    const filas = calcularClasificacion(participantes, jugados.filter((p) => hasta.has(p.jornada!.trim())).map(aClasificacion))
    const fila = filas.find((f) => f.participanteId === clave)!
    return { jornada, puntos: fila.puntos, posicion: fila.posicion, totalEquipos: filas.length }
  })
}

/**
 * @param propia fila de nuestro equipo en la clasificación oficial (lleva `equipoId`), si la hay.
 * @param partidos todos los partidos de la competición.
 * Devuelve `null` si no se puede identificar a nuestro equipo en los partidos.
 */
export function calcularInformacionEquipo(propia: FilaClasificacion | null, partidos: PartidoCompeticion[]): InformacionEquipo | null {
  if (!propia) return null
  const clave = claveDelEquipo({ nombre: propia.equipoNombre, clubIdExterno: propia.clubIdExterno }, partidos)
  if (!clave) return null

  const { resultados: cronologicos, proximos } = partidosDelEquipo(clave, partidos)
  const evolucion = evolucionPorJornada(clave, partidos)

  const local = sedeVacia()
  const visitante = sedeVacia()
  for (const r of cronologicos) {
    const sede = r.esLocal ? local : visitante
    sede.jugados++
    if (r.setsFavor > r.setsContra) sede.ganados++
    else sede.perdidos++
    sede.setsFavor += r.setsFavor
    sede.setsContra += r.setsContra
  }

  const resultados = [...cronologicos].reverse()
  const ultimo = evolucion[evolucion.length - 1]
  return {
    resultados,
    racha: resultados.slice(0, PARTIDOS_RACHA).map((r) => r.setsFavor > r.setsContra),
    evolucion,
    coincideConOficial: ultimo && propia.puntos != null ? ultimo.puntos === propia.puntos : null,
    local,
    visitante,
    proximos,
  }
}

/** Los últimos `n` resultados de un equipo, del más reciente al más antiguo (web pública y listas compactas). */
export function ultimosResultados<T extends { fechaHora: string }>(resultados: T[], n: number): T[] {
  return [...resultados].sort((a, b) => porFecha(b, a)).slice(0, n)
}
