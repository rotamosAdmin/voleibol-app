import { conTransaccion } from '@/lib/db/conTransaccion'
import { etiquetaCompeticion } from './etiquetaCompeticion'

export type FilaClasificacion = {
  equipoNombre: string
  equipoId: string | null
  posicion: number | null
  puntos: number | null
  partidosJugados: number | null
  partidosGanados: number | null
  partidosPerdidos: number | null
  /** Issue #477: id de club del proveedor externo, para el escudo (`/api/escudos/[clubIdExterno]`). `null` sin proveedor con id de club (ManualAdapter/CSVAdapter). */
  clubIdExterno: string | null
}

export type ClasificacionDeEquipo = {
  equipoId: string
  competicionId: string
  competicionEtiqueta: string
  filas: FilaClasificacion[]
}

/**
 * Clasificación de una o varias competiciones enlazadas a `equipoIds`
 * (issue #363) — compartida por `/entrenador/partido`, `/deportista` y
 * `/familia`, mismo patrón que `lib/calendario/obtenerSemanaEntrenamientos.tsx`
 * (compartida por Deportista/Familia). Mismas dos consultas que ya hace
 * `app/admin/temporadas/[id]/page.tsx` para alimentar `ModalCompeticion`:
 * `competiciones` por equipo y `clasificaciones` por competición, ordenada
 * por posición. Un equipo sin competición enlazada, o una competición sin
 * clasificación sincronizada todavía, simplemente no genera entrada — el
 * llamante decide qué `EmptyState` mostrar.
 */
export async function obtenerClasificaciones(equipoIds: string[], usuarioId?: string): Promise<ClasificacionDeEquipo[]> {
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
      `select id, equipo_id, nombre, categoria, genero, division, grupo, tipo_competicion
         from competiciones
        where equipo_id = any($1::uuid[])`,
      [equipoIds]
    )
    if (competiciones.length === 0) return []

    const idsCompeticiones = competiciones.map((c) => c.id)
    const { rows: clasificaciones } = await client.query<{
      competicion_id: string
      equipo_nombre: string
      equipo_id: string | null
      posicion: number | null
      puntos: number | null
      partidos_jugados: number | null
      partidos_ganados: number | null
      partidos_perdidos: number | null
      club_id_externo: string | null
    }>(
      `select competicion_id, equipo_nombre, equipo_id, posicion, puntos, partidos_jugados, partidos_ganados, partidos_perdidos, club_id_externo
         from clasificaciones
        where competicion_id = any($1::uuid[])
        order by competicion_id, posicion`,
      [idsCompeticiones]
    )

    return competiciones
      .map((c): ClasificacionDeEquipo => ({
        equipoId: c.equipo_id,
        competicionId: c.id,
        competicionEtiqueta: etiquetaCompeticion({ ...c, tipoCompeticion: c.tipo_competicion }),
        filas: clasificaciones
          .filter((f) => f.competicion_id === c.id)
          .map((f) => ({
            equipoNombre: f.equipo_nombre,
            equipoId: f.equipo_id,
            posicion: f.posicion,
            puntos: f.puntos,
            partidosJugados: f.partidos_jugados,
            partidosGanados: f.partidos_ganados,
            partidosPerdidos: f.partidos_perdidos,
            clubIdExterno: f.club_id_externo,
          })),
      }))
      .filter((c) => c.filas.length > 0)
  }, usuarioId)
}
