import { resultadosRestoJornada, type ResultadosJornada } from '@/lib/partidos/resultadosCompeticion'
import type { DatosWebPublica } from './formato'

/**
 * Feature #868: resultados del resto de la jornada de un partido en la web
 * pública, con lo que ya trae `datos.json` — la misma regla que la Server
 * Action de la app (`resultadosRestoJornada`). `null` sin competición
 * sincronizada, sin jornada o con un `datos.json` anterior a la #868 (sin
 * `partidosCompeticion`).
 */
export function resultadosJornadaWebPublica(datos: DatosWebPublica, partidoId: string): ResultadosJornada | null {
  const partido = datos.partidos.find((p) => p.id === partidoId)
  if (!partido?.competicionId || !datos.partidosCompeticion) return null
  const delGrupo = datos.partidosCompeticion.filter((p) => p.competicionId === partido.competicionId)
  return resultadosRestoJornada(partido, delGrupo, partido.proveedorCode)
}
