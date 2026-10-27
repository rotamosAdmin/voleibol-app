import { conTransaccion } from '@/lib/db/conTransaccion'
import { etiquetaCompeticion } from './etiquetaCompeticion'
import { sqlOrdenCompeticiones } from './reglasCompeticion'

export type PartidoResultado = {
  id: string
  rival: string
  esLocal: boolean
  fechaHora: string
  setsFavor: number | null
  setsContra: number | null
  /** Número/código de jornada (`partidos.jornada`), si se conoce — issue #518, mismo campo que `obtenerProximoPartidoDeportista.ts` (issue #488). */
  jornada: string | null
}

export type ResultadosDeEquipo = {
  equipoId: string
  competicionId: string
  competicionEtiqueta: string
  partidos: PartidoResultado[]
}

/**
 * Partidos ya jugados de una o varias competiciones enlazadas a
 * `equipoIds` (issue #467, pestaña "Resultados" de
 * `DetalleClasificacionModal`) — mismo patrón que `obtenerClasificaciones.ts`
 * (issue #363): misma consulta de `competiciones` por equipo, y una segunda
 * consulta de `partidos` por competición, ordenada por fecha descendente
 * (el partido más reciente primero). Solo partidos `estado = 'finalizado'`
 * y `origen = 'sincronizado'` — un partido manual no tiene marcador que
 * mostrar aquí (issue #467, decisión explícita del usuario: `sets_favor`/
 * `sets_contra` solo los rellena una sincronización real). Un equipo sin
 * competición enlazada, o una competición sin partidos finalizados
 * todavía, simplemente no genera entrada — el llamante decide qué
 * `EmptyState` mostrar, igual que `obtenerClasificaciones`.
 */
export async function obtenerResultados(equipoIds: string[], usuarioId: string): Promise<ResultadosDeEquipo[]> {
  if (equipoIds.length === 0) return []

  return conTransaccion(async (client) => {
    const { rows: competiciones } = await client.query<{
      id: string
      equipo_id: string
      nombre: string | null
      categoria: string | null
      genero: string | null
      division: string | null
      grupo: string | null
      tipo_competicion: string | null
    }>(
      `select c.id, c.equipo_id, c.nombre, c.categoria, c.genero, c.division, c.grupo, c.tipo_competicion
         from competiciones c
        where c.equipo_id = any($1::uuid[])
        order by ${sqlOrdenCompeticiones('c')}`,
      [equipoIds]
    )
    if (competiciones.length === 0) return []

    const idsCompeticiones = competiciones.map((c) => c.id)
    const { rows: partidos } = await client.query<{
      id: string
      competicion_id: string
      rival: string
      es_local: boolean
      fecha_hora: string
      sets_favor: number | null
      sets_contra: number | null
      jornada: string | null
    }>(
      `select p.id, p.competicion_id, p.rival, p.es_local, e.fecha_hora, p.sets_favor, p.sets_contra, p.jornada
         from partidos p
         join eventos e on e.id = p.evento_id
        where p.competicion_id = any($1::uuid[])
          and p.estado = 'finalizado'
          and p.origen = 'sincronizado'
        order by e.fecha_hora desc`,
      [idsCompeticiones]
    )

    return competiciones
      .map((c): ResultadosDeEquipo => ({
        equipoId: c.equipo_id,
        competicionId: c.id,
        competicionEtiqueta: etiquetaCompeticion({ ...c, tipoCompeticion: c.tipo_competicion }),
        partidos: partidos
          .filter((p) => p.competicion_id === c.id)
          .map((p) => ({
            id: p.id,
            rival: p.rival,
            esLocal: p.es_local,
            fechaHora: p.fecha_hora,
            setsFavor: p.sets_favor,
            setsContra: p.sets_contra,
            jornada: p.jornada,
          })),
      }))
      .filter((c) => c.partidos.length > 0)
  }, usuarioId)
}
