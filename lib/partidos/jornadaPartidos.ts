import { construirFechaHora } from '@/lib/zonaHoraria'
import { partidoJugado } from './resultadoProvisional'

type PartidoConJornada = { jornada: string | null; fechaHora: string; estado: string; resultadoProvisional?: boolean }

/** Mismo orden que el desplegable Jornada: numérico si lo es ("2" antes de "10"). */
export function compararJornadas(a: string, b: string): number {
  return a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' })
}

/** Jornadas distintas de unos partidos, en orden (sin los partidos sin jornada). */
export function jornadasDePartidos(partidos: readonly PartidoConJornada[]): string[] {
  return [...new Set(partidos.map((p) => p.jornada).filter((j): j is string => !!j))].sort(compararJornadas)
}

/**
 * Jornada por defecto del periodo Jornada y de su «Hoy» (feature #807): la
 * del próximo partido pendiente — ni jugado ni cancelado, desde hoy
 * (en la zona del club) — de los partidos dados; si ya no queda ninguno, la
 * última. `null` si ninguno tiene jornada.
 */
export function jornadaActual(partidos: readonly PartidoConJornada[], hoy: string, zona: string): string | null {
  const desde = new Date(construirFechaHora(zona, hoy, '00:00')).getTime()
  const proximo = partidos
    .filter((p) => p.jornada && !partidoJugado(p) && p.estado !== 'cancelado' && new Date(p.fechaHora).getTime() >= desde)
    .sort((a, b) => new Date(a.fechaHora).getTime() - new Date(b.fechaHora).getTime())[0]
  if (proximo) return proximo.jornada
  return jornadasDePartidos(partidos).at(-1) ?? null
}

/**
 * Jornadas anterior y siguiente a `jornada` en `jornadas` (ordenadas), o
 * `null` en los extremos. Si `jornada` no está en la lista (p. ej. el filtro
 * Equipo deja fuera la que se veía), las más cercanas por orden.
 */
export function jornadasVecinas(jornadas: readonly string[], jornada: string | null): { anterior: string | null; siguiente: string | null } {
  if (jornada === null) return { anterior: null, siguiente: null }
  const anteriores = jornadas.filter((j) => compararJornadas(j, jornada) < 0)
  const siguientes = jornadas.filter((j) => compararJornadas(j, jornada) > 0)
  return { anterior: anteriores.at(-1) ?? null, siguiente: siguientes[0] ?? null }
}
