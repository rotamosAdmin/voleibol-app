import { normalizarNombreEquipo } from '@/lib/competiciones/filaRivalClasificacion'

/**
 * Feature #868: partidos de toda la competición (`partidos_competicion`), no
 * solo los de nuestro equipo. De ellos salen los resultados del resto de la
 * jornada (`resultadosRestoJornada`) y el historial del rival
 * (`historialRival`). Los usan la Server Action de la app y la web pública
 * (con `datos.json`).
 */

export type EquipoPartidoCompeticion = { nombre: string; clubIdExterno: string | null }

export type PartidoCompeticion = {
  /** `partidos_competicion.external_id`. */
  id: string
  competicionId: string
  /** Partido de nuestro equipo que corresponde a este (`partidos.id`), si es de los nuestros. */
  partidoId: string | null
  jornada: string | null
  fechaHora: string
  fechaPorConfirmar: boolean
  local: EquipoPartidoCompeticion
  visitante: EquipoPartidoCompeticion
  estado: string
  setsLocal: number | null
  setsVisitante: number | null
  /** Puntos de cada set, local primero. */
  detalleSets: { local: number; visitante: number }[] | null
}

/** Resultados del resto de encuentros de la jornada de un partido (`ModalResultadosJornada`). */
export type ResultadosJornada = {
  jornada: string
  proveedorCode: string | null
  /** Sin el partido de nuestro equipo, por fecha. */
  partidos: PartidoCompeticion[]
}

/** Un partido del rival en la competición, visto desde el rival (`AnalisisRivalModal`). */
export type ResultadoRival = {
  partidoId: string
  jornada: string | null
  fechaHora: string
  esLocal: boolean
  contrario: EquipoPartidoCompeticion
  setsRival: number
  setsContrario: number
  /** Puntos de cada set, rival primero. */
  detalleSets: { favor: number; contra: number }[] | null
}

export function partidoFinalizadoConMarcador(p: PartidoCompeticion): boolean {
  return p.estado === 'finalizado' && p.setsLocal != null && p.setsVisitante != null
}

function porFecha(a: PartidoCompeticion, b: PartidoCompeticion): number {
  return new Date(a.fechaHora).getTime() - new Date(b.fechaHora).getTime() || a.local.nombre.localeCompare(b.local.nombre, 'es')
}

/**
 * Los demás partidos de la jornada de `partido` en su competición. Vacío si
 * el partido no tiene jornada. Un partido no disputado sale sin resultado.
 */
export function resultadosRestoJornada(
  partido: { id: string; jornada: string | null },
  partidosCompeticion: PartidoCompeticion[],
  proveedorCode: string | null
): ResultadosJornada | null {
  const jornada = partido.jornada?.trim()
  if (!jornada) return null
  const partidos = partidosCompeticion.filter((p) => p.jornada?.trim() === jornada && p.partidoId !== partido.id).sort(porFecha)
  return { jornada, proveedorCode, partidos }
}

/**
 * Nombre o, si no coincide (abreviaturas, sufijos), id de club del
 * organizador — solo si ese club tiene un único equipo en la competición,
 * porque un club puede inscribir varios en el mismo grupo (mismo criterio
 * que `buscarFilaEquipo`/`mismoRival`).
 */
function esElEquipo(
  candidato: EquipoPartidoCompeticion,
  buscado: { nombre: string; clubIdExterno: string | null },
  equiposDelClub: (clubIdExterno: string) => number
): boolean {
  if (normalizarNombreEquipo(candidato.nombre) === normalizarNombreEquipo(buscado.nombre)) return true
  if (!buscado.clubIdExterno || candidato.clubIdExterno !== buscado.clubIdExterno) return false
  return equiposDelClub(buscado.clubIdExterno) <= 1
}

/**
 * Partidos ya jugados del rival en la competición, del más antiguo al más
 * reciente, anteriores al inicio de `partido`: lo que pase desde que empieza
 * nuestro partido no cambia su historial (igual que la posición en la
 * clasificación). Incluye los jugados contra nuestro equipo.
 */
export function historialRival(
  partido: { rival: string; rivalClubIdExterno: string | null; fechaHora: string },
  partidosCompeticion: PartidoCompeticion[]
): ResultadoRival[] {
  const inicio = new Date(partido.fechaHora).getTime()
  const equiposPorClub = new Map<string, Set<string>>()
  for (const p of partidosCompeticion) {
    for (const e of [p.local, p.visitante]) {
      if (!e.clubIdExterno) continue
      const nombres = equiposPorClub.get(e.clubIdExterno) ?? new Set<string>()
      nombres.add(normalizarNombreEquipo(e.nombre))
      equiposPorClub.set(e.clubIdExterno, nombres)
    }
  }
  const equiposDelClub = (clubIdExterno: string) => equiposPorClub.get(clubIdExterno)?.size ?? 0
  const rival = { nombre: partido.rival, clubIdExterno: partido.rivalClubIdExterno }

  return partidosCompeticion
    .filter((p) => partidoFinalizadoConMarcador(p) && !p.fechaPorConfirmar && new Date(p.fechaHora).getTime() < inicio)
    .sort(porFecha)
    .flatMap((p): ResultadoRival[] => {
      const esLocal = esElEquipo(p.local, rival, equiposDelClub)
      if (!esLocal && !esElEquipo(p.visitante, rival, equiposDelClub)) return []
      return [
        {
          partidoId: p.id,
          jornada: p.jornada,
          fechaHora: p.fechaHora,
          esLocal,
          contrario: esLocal ? p.visitante : p.local,
          setsRival: (esLocal ? p.setsLocal : p.setsVisitante)!,
          setsContrario: (esLocal ? p.setsVisitante : p.setsLocal)!,
          detalleSets: p.detalleSets?.map((s) => (esLocal ? { favor: s.local, contra: s.visitante } : { favor: s.visitante, contra: s.local })) ?? null,
        },
      ]
    })
}
