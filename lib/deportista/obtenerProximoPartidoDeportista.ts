import { conTransaccion } from '@/lib/db/conTransaccion'

export type ProximoPartidoDeportista = {
  id: string
  rival: string
  esLocal: boolean
  fechaHora: string
  duracionMinutos: number | null
  estado: string
  equipoNombre: string
  lugar: string | null
  pabellonNombre: string | null
  canchaNombre: string | null
}

const ESTADOS_EXCLUIDOS = ['cancelado', 'finalizado']

/**
 * Próximo partido no cancelado/finalizado de cualquiera de los equipos del
 * deportista (issue #432) — mismo criterio de consulta que
 * `app/entrenador/partido/page.tsx`, acotado por `equipo_id` en vez de
 * `entrenador_id` (un deportista no depende de quién entrena el partido).
 * `pabellonNombre`/`canchaNombre` solo se rellenan si el partido es en
 * casa; fuera, el lugar de referencia es `lugar` (texto libre).
 */
export async function obtenerProximoPartidoDeportista(
  equipoIds: string[],
  usuarioId?: string
): Promise<ProximoPartidoDeportista | null> {
  if (equipoIds.length === 0) return null

  return conTransaccion(async (client) => {
    const { rows } = await client.query(
      `select
         p.id, p.rival, p.es_local, p.lugar, p.estado,
         e.fecha_hora, e.duracion_minutos,
         eq.nombre as equipo_nombre,
         ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre
       from partidos p
       join eventos e on e.id = p.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = ca.pabellon_id
       where e.equipo_id = any($1::uuid[])
         and e.fecha_hora >= now()
         and p.estado <> all($2::text[])
       order by e.fecha_hora asc
       limit 1`,
      [equipoIds, ESTADOS_EXCLUIDOS]
    )
    if (rows.length === 0) return null

    const p = rows[0]
    return {
      id: p.id,
      rival: p.rival,
      esLocal: p.es_local,
      fechaHora: p.fecha_hora,
      duracionMinutos: p.duracion_minutos,
      estado: p.estado,
      equipoNombre: p.equipo_nombre,
      lugar: p.lugar,
      pabellonNombre: p.es_local ? p.pabellon_nombre : null,
      canchaNombre: p.es_local ? p.cancha_nombre : null,
    }
  }, usuarioId)
}
