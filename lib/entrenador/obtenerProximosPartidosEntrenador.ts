import { conTransaccion } from '@/lib/db/conTransaccion'

export type ProximoPartidoEntrenador = {
  id: string
  rival: string
  esLocal: boolean
  lugar: string | null
  fechaHora: string
  equipoId: string
  equipoNombre: string
  tipoLiga: string | null
  canchaNombre: string | null
  pabellonNombre: string | null
}

/**
 * Próximos partidos de TODOS los equipos del entrenador (issue #508,
 * `getUpcomingMatches` — épica #506: "Próximos partidos muestra todos los
 * equipos"), no solo los que tiene asignados como `partidos.entrenador_id`
 * (a diferencia de la línea de tiempo de "Hoy", ver
 * `obtenerEventosHoyEntrenador`). `equipoIds` ya resueltos por el llamante,
 * mismo patrón que `obtenerClasificaciones(equipoIds, ...)`. Mismo criterio
 * que la versión admin (`lib/resumen/obtenerProximosPartidos.ts`): excluye
 * `estado = 'cancelado'` y limita a los 2 más próximos.
 */
export async function obtenerProximosPartidosEntrenador(
  equipoIds: string[],
  usuarioId?: string
): Promise<ProximoPartidoEntrenador[]> {
  if (equipoIds.length === 0) return []

  return conTransaccion(async (client) => {
    const { rows } = await client.query<{
      id: string
      rival: string
      es_local: boolean
      lugar: string | null
      fecha_hora: string
      equipo_id: string
      equipo_nombre: string
      tipo_liga: string | null
      cancha_nombre: string | null
      pabellon_nombre: string | null
    }>(
      `select
         p.id, p.rival, p.es_local, p.lugar,
         e.fecha_hora, eq.id as equipo_id, eq.nombre as equipo_nombre, eq.tipo_liga,
         ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre
       from partidos p
       join eventos e on e.id = p.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = ca.pabellon_id
       where e.equipo_id = any($1::uuid[])
         and e.fecha_hora >= now() and p.estado <> 'cancelado'
       order by e.fecha_hora asc
       limit 2`,
      [equipoIds]
    )

    return rows.map((p) => ({
      id: p.id,
      rival: p.rival,
      esLocal: p.es_local,
      lugar: p.lugar,
      fechaHora: p.fecha_hora,
      equipoId: p.equipo_id,
      equipoNombre: p.equipo_nombre,
      tipoLiga: p.tipo_liga,
      canchaNombre: p.cancha_nombre,
      pabellonNombre: p.pabellon_nombre,
    }))
  }, usuarioId)
}
