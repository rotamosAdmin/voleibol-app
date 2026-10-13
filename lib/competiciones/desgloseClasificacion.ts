import type { DesgloseClasificacion } from './proveedores/CompetitionProvider'

/** Feature #742: columnas del desglose en `clasificaciones` y en la vista `web_publica_clasificaciones` (mismos nombres). */
export const COLUMNAS_DESGLOSE_CLASIFICACION =
  'partidos_ganados_3, partidos_ganados_2, partidos_perdidos_1, partidos_perdidos_0, sets_favor, sets_contra, puntos_favor, puntos_contra'

export type DesgloseClasificacionBD = {
  partidos_ganados_3: number | null
  partidos_ganados_2: number | null
  partidos_perdidos_1: number | null
  partidos_perdidos_0: number | null
  sets_favor: number | null
  sets_contra: number | null
  puntos_favor: number | null
  puntos_contra: number | null
}

/** Fila de la base de datos → `DesgloseClasificacion` de la app. */
export function desgloseDeFilaBD(f: DesgloseClasificacionBD): DesgloseClasificacion {
  return {
    partidosGanados3: f.partidos_ganados_3,
    partidosGanados2: f.partidos_ganados_2,
    partidosPerdidos1: f.partidos_perdidos_1,
    partidosPerdidos0: f.partidos_perdidos_0,
    setsFavor: f.sets_favor,
    setsContra: f.sets_contra,
    puntosFavor: f.puntos_favor,
    puntosContra: f.puntos_contra,
  }
}
