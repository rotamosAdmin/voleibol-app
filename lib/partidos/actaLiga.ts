import type { ActaPartidoLiga } from '@/lib/ligas/actaPartidoLigaDb'

/**
 * Acta de un partido de liga tal como la guarda el club (feature #877,
 * `partidos.acta_liga`): la del árbitro (`ActaPartidoLiga`, local y visitante
 * tal cual los anotó) más los nombres de ambos equipos y quién no se presentó.
 * En la web pública llega sin `arbitroInicia`, `arbitroFinaliza` ni
 * `correcciones` (los quita la vista `web_publica_partidos`: ningún dato de
 * personas), por eso son opcionales.
 */
export type ActaLigaClub = Omit<ActaPartidoLiga, 'arbitroInicia' | 'arbitroFinaliza' | 'correcciones'> &
  Partial<Pick<ActaPartidoLiga, 'arbitroInicia' | 'arbitroFinaliza' | 'correcciones'>> & {
    localNombre: string
    visitanteNombre: string
    /** Nombre del equipo que no se presentó, si lo hubo. */
    ausenteNombre?: string | null
  }

/**
 * El acta sin datos de personas (feature #966): quita `arbitroInicia`,
 * `arbitroFinaliza` y `correcciones`, lo mismo que la vista
 * `web_publica_partidos` hace con `partidos.acta_liga`. La de la página
 * pública `/liga/acta/<id>`.
 */
export function actaSinPersonas(acta: ActaLigaClub): ActaLigaClub {
  const { arbitroInicia: _arbitroInicia, arbitroFinaliza: _arbitroFinaliza, correcciones: _correcciones, ...publica } = acta
  return publica
}
