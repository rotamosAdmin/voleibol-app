import type { FilaResultado } from '@/components/equipos/ListaResultadosEquipo'
import { ultimosResultados } from '@/lib/equipos/informacionEquipo'
import { esEquipoDescanso } from '@/lib/partidos/descanso'
import type { DatosWebPublica } from './formato'

/** Resultados de un equipo que muestra la web pública. */
export const RESULTADOS_EQUIPO_WEB_PUBLICA = 5

/**
 * Feature #1066: los últimos resultados de un equipo en la web pública, con lo
 * que ya trae `datos.json` (sus partidos finalizados con marcador). Es lo
 * único que la web publica de un equipo: la evolución y el resto son de la
 * app. El más reciente primero.
 */
export function ultimosResultadosEquipoWebPublica(datos: DatosWebPublica, equipoId: string): FilaResultado[] {
  const jugados = datos.partidos
    .filter((p) => p.equipoId === equipoId && p.estado === 'finalizado' && p.setsFavor != null && p.setsContra != null && !esEquipoDescanso(p.rival))
    .map(
      (p): FilaResultado => ({
        id: p.id,
        jornada: p.jornada,
        fechaHora: p.fechaHora,
        esLocal: p.esLocal,
        rival: p.rival,
        rivalClubIdExterno: p.rivalClubIdExterno,
        setsFavor: p.setsFavor!,
        setsContra: p.setsContra!,
        detalleSets: p.detalleSets,
      })
    )
  return ultimosResultados(jugados, RESULTADOS_EQUIPO_WEB_PUBLICA)
}
