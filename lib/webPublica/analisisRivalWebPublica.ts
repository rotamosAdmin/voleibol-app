import { calcularAnalisisRival, type AnalisisRival } from '@/lib/partidos/analisisRival'
import type { DatosWebPublica } from './formato'

/**
 * Feature #799: análisis del rival en la web pública, con lo que ya trae
 * `datos.json` (clasificaciones y partidos de la temporada activa) — la
 * misma regla que la Server Action de la app (`calcularAnalisisRival`).
 * `null` sin competición sincronizada (o con un `datos.json` anterior a la
 * #799, que no trae `competicionId`).
 *
 * Bugfix #805: sin valoración («más fuerte / parejo / asequible») ni su
 * aviso de pocos datos — es una web abierta y no califica a los rivales,
 * solo compara datos. `AnalisisRivalModal` oculta ese bloque sin valoración.
 */
export function analisisRivalWebPublica(datos: DatosWebPublica, partidoId: string): AnalisisRival | null {
  const partido = datos.partidos.find((p) => p.id === partidoId)
  if (!partido?.competicionId) return null
  const filas = datos.clasificaciones.find((c) => c.competicionId === partido.competicionId)?.filas ?? []
  const partidosCompeticion = datos.partidos.filter((p) => p.competicionId === partido.competicionId)
  const todosLosPartidos = (datos.partidosCompeticion ?? []).filter((p) => p.competicionId === partido.competicionId)
  return { ...calcularAnalisisRival(partido, filas, partidosCompeticion, todosLosPartidos), valoracion: null, pocosDatos: false }
}
