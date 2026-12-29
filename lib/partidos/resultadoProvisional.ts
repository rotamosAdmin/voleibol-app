/**
 * Feature #1110: el resultado del marcador en directo, mientras no hay uno
 * oficial ni puesto a mano. El partido sigue sin finalizar en la base; estas
 * reglas son solo para mostrarlo.
 */
export const ETIQUETA_RESULTADO_PROVISIONAL = 'Provisional'

/** `true` si el partido va entre los jugados: finalizado o con resultado provisional. */
export function partidoJugado(partido: { estado: string; resultadoProvisional?: boolean }): boolean {
  return partido.estado === 'finalizado' || !!partido.resultadoProvisional
}

/** Lo que sigue al marcador en las listas compactas: « · provisional», « · manual» o nada si es el oficial. */
export function origenResultado(partido: { resultadoProvisional?: boolean; resultadoManual?: boolean }): string | null {
  return partido.resultadoProvisional ? ' · provisional' : partido.resultadoManual ? ' · manual' : null
}

/** Verde si se ganó y rojo si se perdió; un amistoso del marcador en directo puede acabar en empate. */
export function claseResultado({ setsFavor, setsContra }: { setsFavor: number | null; setsContra: number | null }): string {
  if (setsFavor === setsContra) return 'text-ink'
  return setsFavor! > setsContra! ? 'text-club' : 'text-danger'
}
