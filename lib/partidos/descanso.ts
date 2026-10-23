import type { PartidoCompeticion } from '@/lib/partidos/resultadosCompeticion'

/**
 * Feature #870: en una competición con un número impar de equipos, en cada
 * jornada descansa uno. La federación lo publica como un partido contra un
 * equipo llamado «DESCANSA» (que nunca se juega).
 */
export const TEXTO_DESCANSA_JORNADA = 'Descansa esta jornada'

export function esEquipoDescanso(nombre: string | null | undefined): boolean {
  // La federación puede añadir algo detrás («DESCANSA», «DESCANSA 4»...).
  return /^descansa(?![\p{L}\p{N}])/iu.test(nombre?.trim() ?? '')
}

/**
 * Fragmento SQL (sobre `partidos_competicion` con alias `pcm`) que deja fuera
 * los encuentros contra «DESCANSA»: nunca se finalizan y bloquearían la
 * jornada para siempre.
 */
export const SQL_SIN_DESCANSO = `btrim(pcm.local_nombre) !~* '^descansa([^[:alnum:]]|$)' and btrim(pcm.visitante_nombre) !~* '^descansa([^[:alnum:]]|$)'`

/**
 * Fragmento SQL (sobre `partidos` con alias `p`) que deja fuera los partidos
 * cuyo rival es «DESCANSA»: no se juegan, así que no son «próximos».
 */
export const SQL_RIVAL_NO_DESCANSA = `btrim(p.rival) !~* '^descansa([^[:alnum:]]|$)'`

/**
 * La jornada ha terminado cuando tiene encuentros y todos (menos el de
 * «DESCANSA») están finalizados. Equivale a `jornada_terminada` de
 * `obtenerPartidosAdmin`; la web pública lo calcula con esto sobre los
 * partidos de la competición de `datos.json`.
 */
export function jornadaTerminada(competicionId: string | null, jornada: string | null, partidosCompeticion: PartidoCompeticion[]): boolean {
  if (!competicionId || !jornada) return false
  const de = partidosCompeticion.filter(
    (p) => p.competicionId === competicionId && p.jornada === jornada && !esEquipoDescanso(p.local.nombre) && !esEquipoDescanso(p.visitante.nombre)
  )
  return de.length > 0 && de.every((p) => p.estado === 'finalizado')
}

/** «Equipo vs Rival» o, si el rival es «DESCANSA», «Equipo · Descansa esta jornada». */
export function textoContraRival(equipo: string, rival: string | null | undefined): string {
  return esEquipoDescanso(rival) ? `${equipo} · ${TEXTO_DESCANSA_JORNADA}` : `${equipo} vs ${rival}`
}
