import type { FilaClasificacion } from '@/lib/competiciones/obtenerClasificaciones'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import { buscarFilaEquipo, hayJornadasDisputadas, mismoRival } from '@/lib/competiciones/filaRivalClasificacion'
import { historialRival, type PartidoCompeticion, type ResultadoRival } from './resultadosCompeticion'

/**
 * Feature #799: análisis del rival de un partido, para valorar si es un
 * equipo potente. Se calcula con la clasificación actual de la competición
 * y los partidos de nuestro equipo en ella (solo se guardan los del club:
 * no hay partidos del rival contra otros equipos). Lo usan la Server Action
 * de la app (`app/analisisRivalActions.ts`) y la web pública, con
 * `datos.json`.
 */

/** Diferencia de % de victorias (en puntos) a partir de la cual el rival se considera más fuerte o asequible. */
export const UMBRAL_VALORACION_RIVAL = 15

/** Partidos jugados por debajo de los cuales la valoración se hace con pocos datos y se avisa de ello. */
export const MINIMO_PARTIDOS_VALORACION_RIVAL = 5

export type ValoracionRival = 'mas_fuerte' | 'parejo' | 'asequible'

export const ETIQUETA_VALORACION_RIVAL: Record<ValoracionRival, string> = {
  mas_fuerte: 'Rival más fuerte',
  parejo: 'Rival parejo',
  asequible: 'Rival asequible',
}

export type CifrasEquipo = {
  nombre: string
  posicion: number | null
  puntos: number | null
  jugados: number | null
  ganados: number | null
  perdidos: number | null
  /** 0-100, redondeado; `null` sin partidos jugados. */
  porcentajeVictorias: number | null
  ganados3: number | null
  ganados2: number | null
  perdidos1: number | null
  perdidos0: number | null
  setsFavor: number | null
  setsContra: number | null
  puntosFavor: number | null
  puntosContra: number | null
}

export type EnfrentamientoPrevio = {
  partidoId: string
  fechaHora: string
  esLocal: boolean
  setsFavor: number
  setsContra: number
  detalleSets: { favor: number; contra: number }[] | null
  resultadoManual: boolean
}

export type AnalisisRival = {
  rival: string
  rivalClubIdExterno: string | null
  proveedorCode: string | null
  /** Equipos de la clasificación (0 si todavía no hay). */
  totalEquipos: number
  hayJornadas: boolean
  /** `null` si el rival no aparece en la clasificación. */
  cifrasRival: CifrasEquipo | null
  cifrasPropias: CifrasEquipo | null
  /** `null` si falta alguno de los dos equipos o alguno no ha jugado. */
  valoracion: ValoracionRival | null
  /** Con valoración, alguno de los dos equipos ha jugado menos de `MINIMO_PARTIDOS_VALORACION_RIVAL` partidos: la estimación puede no ser acertada. */
  pocosDatos: boolean
  /** Partidos de nuestro equipo contra este rival en la competición, ya disputados antes de este, del más antiguo al más reciente. */
  enfrentamientos: EnfrentamientoPrevio[]
  /**
   * Feature #868: partidos del rival en la competición anteriores al nuestro
   * (contra cualquier equipo, no solo nosotros), del más antiguo al más
   * reciente. Vacío si todavía no se han guardado los de la competición.
   * Opcional: un `datos.json` de la web pública anterior a la #868 no lo trae.
   */
  resultadosRival?: ResultadoRival[]
}

export type PartidoParaAnalisis = Pick<
  PartidoCalendarioDeportista,
  | 'id'
  | 'rival'
  | 'rivalClubIdExterno'
  | 'proveedorCode'
  | 'fechaHora'
  | 'esLocal'
  | 'estado'
  | 'setsFavor'
  | 'setsContra'
  | 'detalleSets'
  | 'resultadoManual'
>

export function cifras(fila: FilaClasificacion): CifrasEquipo {
  const jugados = fila.partidosJugados
  return {
    nombre: fila.equipoNombre,
    posicion: fila.posicion,
    puntos: fila.puntos,
    jugados,
    ganados: fila.partidosGanados,
    perdidos: fila.partidosPerdidos,
    porcentajeVictorias: jugados && fila.partidosGanados != null ? Math.round((fila.partidosGanados / jugados) * 100) : null,
    ganados3: fila.partidosGanados3 ?? null,
    ganados2: fila.partidosGanados2 ?? null,
    perdidos1: fila.partidosPerdidos1 ?? null,
    perdidos0: fila.partidosPerdidos0 ?? null,
    setsFavor: fila.setsFavor ?? null,
    setsContra: fila.setsContra ?? null,
    puntosFavor: fila.puntosFavor ?? null,
    puntosContra: fila.puntosContra ?? null,
  }
}

export function valorarRival(rival: CifrasEquipo | null, propias: CifrasEquipo | null): ValoracionRival | null {
  if (rival?.porcentajeVictorias == null || propias?.porcentajeVictorias == null) return null
  const diferencia = rival.porcentajeVictorias - propias.porcentajeVictorias
  if (diferencia >= UMBRAL_VALORACION_RIVAL) return 'mas_fuerte'
  if (diferencia <= -UMBRAL_VALORACION_RIVAL) return 'asequible'
  return 'parejo'
}

/**
 * @param partido el partido cuyo rival se analiza.
 * @param filas clasificación de su competición (la fila propia lleva `equipoId`).
 * @param partidosCompeticion partidos de nuestro equipo en esa misma competición (puede incluir `partido`).
 * @param todosLosPartidos feature #868: todos los partidos de la competición, de los que sale `resultadosRival`.
 */
export function calcularAnalisisRival(
  partido: PartidoParaAnalisis,
  filas: FilaClasificacion[],
  partidosCompeticion: PartidoParaAnalisis[],
  todosLosPartidos: PartidoCompeticion[] = []
): AnalisisRival {
  const hayJornadas = hayJornadasDisputadas(filas)
  const filaRival = buscarFilaEquipo(filas, partido.rival, partido.rivalClubIdExterno)
  const filaPropia = filas.find((f) => f.equipoId) ?? null
  const cifrasRival = hayJornadas && filaRival ? cifras(filaRival) : null
  const cifrasPropias = hayJornadas && filaPropia ? cifras(filaPropia) : null

  const valoracion = valorarRival(cifrasRival, cifrasPropias)

  const inicio = new Date(partido.fechaHora).getTime()
  const enfrentamientos = partidosCompeticion
    .filter(
      (p) =>
        p.id !== partido.id &&
        p.estado === 'finalizado' &&
        p.setsFavor != null &&
        p.setsContra != null &&
        new Date(p.fechaHora).getTime() < inicio &&
        mismoRival(p, partido, filas)
    )
    .sort((a, b) => new Date(a.fechaHora).getTime() - new Date(b.fechaHora).getTime())
    .map((p) => ({
      partidoId: p.id,
      fechaHora: p.fechaHora,
      esLocal: p.esLocal,
      setsFavor: p.setsFavor!,
      setsContra: p.setsContra!,
      detalleSets: p.detalleSets,
      resultadoManual: p.resultadoManual ?? false,
    }))

  return {
    rival: partido.rival,
    rivalClubIdExterno: partido.rivalClubIdExterno,
    proveedorCode: partido.proveedorCode,
    totalEquipos: filas.length,
    hayJornadas,
    cifrasRival,
    cifrasPropias,
    valoracion,
    pocosDatos:
      valoracion !== null && Math.min(cifrasRival!.jugados ?? 0, cifrasPropias!.jugados ?? 0) < MINIMO_PARTIDOS_VALORACION_RIVAL,
    enfrentamientos,
    resultadosRival: historialRival(partido, todosLosPartidos),
  }
}
