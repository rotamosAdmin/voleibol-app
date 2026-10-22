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
