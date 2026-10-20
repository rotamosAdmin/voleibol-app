import { construirFechaHora, sumarDias } from '@/lib/zonaHoraria'
import type { IntervaloResuelto } from '@/lib/partidos/intervaloPartidos'
import type { PartidoAdmin } from '@/lib/partidos/obtenerPartidosAdmin'

/**
 * Partidos de un intervalo en la web pública (feature #728): el mismo
 * criterio que `obtenerPartidosAdmin` en el servidor (`fecha_hora >= inicio
 * 00:00` y `< día siguiente al fin 00:00`, en la zona del club — CLAUDE.md
 * §"Rangos de fecha"), pero en el navegador, sobre los partidos de la
 * temporada activa que trae `datos.json`. "Temporada" y "Jornada" (feature
 * #807), todos.
 */
export function partidosDelIntervalo(partidos: PartidoAdmin[], intervalo: IntervaloResuelto, zona: string): PartidoAdmin[] {
  if (!('inicio' in intervalo)) return partidos
  const desde = new Date(construirFechaHora(zona, intervalo.inicio, '00:00')).getTime()
  const hasta = new Date(construirFechaHora(zona, sumarDias(intervalo.fin, 1), '00:00')).getTime()
  return partidos.filter((p) => {
    const instante = new Date(p.fechaHora).getTime()
    return instante >= desde && instante < hasta
  })
}
