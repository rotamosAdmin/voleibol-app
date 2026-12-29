import { esEquipoDescanso } from '@/lib/partidos/descanso'

/**
 * Cuándo se ofrece anotar o seguir un partido en el marcador en directo
 * (feature #1109). Reglas puras: las usan la Server Action, que decide, y el
 * componente, que solo pregunta por los partidos que pueden tener marcador.
 */

/** «Anotar» sale desde una hora antes del partido… */
export const MINUTOS_ANTES_PARA_ANOTAR = 60
/** …hasta cuatro después, si nadie ha empezado. */
export const MINUTOS_DESPUES_PARA_ANOTAR = 4 * 60
/** Lo que se deja seguir un partido empezado que nadie termina. */
export const MINUTOS_MAXIMOS_EN_JUEGO = 24 * 60

/** Lo que puede hacer quien mira: la familia y los entrenadores anotan; el deportista solo sigue. */
export type RelacionMarcador = 'anotar' | 'seguir'

export type EstadoMarcadorPartido = 'sin_empezar' | 'en_juego' | 'terminado'

export type PartidoConMarcador = {
  id: string
  /** `partidos.estado`. */
  estado?: string
  fechaHora: string | Date
  fechaPorConfirmar?: boolean
  rival: string
}

const ESTADOS_QUE_NO_SE_JUEGAN = ['cancelado', 'aplazado']

function minutosDesdeElInicio(partido: PartidoConMarcador, ahora: Date): number {
  return (ahora.getTime() - new Date(partido.fechaHora).getTime()) / 60_000
}

/** `true` si el partido se juega y está en las horas en las que puede anotarse o seguirse. */
export function puedeTenerMarcador(partido: PartidoConMarcador, ahora: Date): boolean {
  if (partido.fechaPorConfirmar || esEquipoDescanso(partido.rival)) return false
  if (partido.estado && ESTADOS_QUE_NO_SE_JUEGAN.includes(partido.estado)) return false
  const minutos = minutosDesdeElInicio(partido, ahora)
  return minutos >= -MINUTOS_ANTES_PARA_ANOTAR && minutos <= MINUTOS_MAXIMOS_EN_JUEGO
}

export type AccionesMarcadorPartido = {
  /** «Anotar» si nadie ha empezado; «Anotar yo» (relevo) si ya hay quien anota. */
  anotar: 'empezar' | 'relevo' | null
  seguir: boolean
}

const NINGUNA: AccionesMarcadorPartido = { anotar: null, seguir: false }

/**
 * Un partido finalizado (por la federación o a mano) no se empieza a anotar ni
 * se releva, pero si alguien lo estaba anotando se sigue hasta que termine.
 */
export function accionesMarcador(
  partido: PartidoConMarcador,
  relacion: RelacionMarcador | null,
  estadoMarcador: EstadoMarcadorPartido,
  ahora: Date
): AccionesMarcadorPartido {
  if (!relacion || estadoMarcador === 'terminado' || !puedeTenerMarcador(partido, ahora)) return NINGUNA
  const puedeAnotar = relacion === 'anotar' && partido.estado !== 'finalizado'
  if (estadoMarcador === 'en_juego') return { anotar: puedeAnotar ? 'relevo' : null, seguir: true }
  const enPlazo = minutosDesdeElInicio(partido, ahora) <= MINUTOS_DESPUES_PARA_ANOTAR
  return { anotar: puedeAnotar && enPlazo ? 'empezar' : null, seguir: false }
}
