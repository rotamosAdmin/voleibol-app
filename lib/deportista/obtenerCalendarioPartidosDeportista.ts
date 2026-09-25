import { conTransaccion } from '@/lib/db/conTransaccion'

export type PartidoCalendarioDeportista = {
  id: string
  rival: string
  esLocal: boolean
  fechaHora: string
  duracionMinutos: number | null
  estado: string
  equipoId: string
  equipoNombre: string
  lugar: string | null
  pabellonNombre: string | null
  canchaNombre: string | null
}

/**
 * Calendario completo de partidos (pasados y futuros) de cualquiera de los
 * equipos del deportista (issue #432, `getTeamMatches`) — misma consulta
 * base que `obtenerProximoPartidoDeportista.ts`, sin acotar por fecha ni
 * estado: el llamante decide qué agrupar/ocultar, igual que
 * `app/entrenador/partido/page.tsx` con `mostrarTodas`.
 */
export async function obtenerCalendarioPartidosDeportista(
  equipoIds: string[],
  usuarioId?: string
): Promise<PartidoCalendarioDeportista[]> {
  if (equipoIds.length === 0) return []

  return conTransaccion(async (client) => {
    const { rows } = await client.query(
      `select
         p.id, p.rival, p.es_local, p.lugar, p.estado,
         e.fecha_hora, e.duracion_minutos,
         eq.id as equipo_id, eq.nombre as equipo_nombre,
         ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre
       from partidos p
       join eventos e on e.id = p.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = ca.pabellon_id
       where e.equipo_id = any($1::uuid[])
       order by e.fecha_hora asc`,
      [equipoIds]
    )

    return rows.map((p: any) => ({
      id: p.id,
      rival: p.rival,
      esLocal: p.es_local,
      fechaHora: p.fecha_hora,
      duracionMinutos: p.duracion_minutos,
      estado: p.estado,
      equipoId: p.equipo_id,
      equipoNombre: p.equipo_nombre,
      lugar: p.lugar,
      pabellonNombre: p.es_local ? p.pabellon_nombre : null,
      canchaNombre: p.es_local ? p.cancha_nombre : null,
    }))
  }, usuarioId)
}
