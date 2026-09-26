import { conTransaccion } from '@/lib/db/conTransaccion'
import type { ProximoPartidoDeportista } from './obtenerProximoPartidoDeportista'

export type PartidoCalendarioDeportista = ProximoPartidoDeportista & {
  equipoId: string
  /** Resultado en sets si el partido está `finalizado` y `origen = 'sincronizado'` (mismo criterio que `obtenerResultados.ts`, issue #467) — `null` en cualquier otro caso. */
  setsFavor: number | null
  setsContra: number | null
}

/**
 * Calendario completo de partidos (pasados y futuros) de cualquiera de los
 * equipos del deportista (issue #432, `getTeamMatches`) — misma consulta
 * base que `obtenerProximoPartidoDeportista.ts`, sin acotar por fecha ni
 * estado: el llamante decide qué agrupar/ocultar, igual que
 * `app/entrenador/partido/page.tsx` con `mostrarTodas`.
 *
 * Issue #444 (`CalendarioPartidosCard`/`DetalleCalendarioPartidosModal`)
 * amplió el resultado con los mismos campos que ya devuelve
 * `obtenerProximoPartidoDeportista` (`eventoId`, `tipoLiga`, `categoria`,
 * `competicionGrupo`, `direccion`/`pabellonDireccion`, `respuestaActual`) —
 * necesarios para poder reabrir `DetalleProximoPartidoModal` tal cual desde
 * una fila de esta lista, sin duplicar esa composición — más
 * `setsFavor`/`setsContra` para el resultado de un partido ya jugado. El
 * badge de tipo sigue siendo el `tipoLiga` real del equipo (no existe una
 * distinción Liga/Amistoso en `partidos`, mismo criterio ya fijado para
 * `ProximoPartidoCard`/`BloqueProximosPartidos`, ver
 * docs/DESIGN.md §"Deportista (épica #430)").
 */
export async function obtenerCalendarioPartidosDeportista(
  equipoIds: string[],
  usuarioId?: string
): Promise<PartidoCalendarioDeportista[]> {
  if (equipoIds.length === 0) return []

  return conTransaccion(async (client) => {
    const { rows } = await client.query<{
      id: string
      evento_id: string
      rival: string
      es_local: boolean
      lugar: string | null
      direccion: string | null
      estado: string
      origen: string
      club_id_externo: string | null
      rival_club_id_externo: string | null
      sets_favor: number | null
      sets_contra: number | null
      fecha_hora: string
      duracion_minutos: number | null
      equipo_id: string
      equipo_nombre: string
      tipo_liga: string | null
      categoria: string | null
      competicion_grupo: string | null
      cancha_nombre: string | null
      pabellon_nombre: string | null
      pabellon_direccion: string | null
      asistencia_estado: 'confirmado' | 'rechazado' | 'pendiente' | null
      asistencia_motivo: string | null
    }>(
      `select
         p.id, p.evento_id, p.rival, p.es_local, p.lugar, p.direccion, p.estado,
         p.origen, p.club_id_externo, p.rival_club_id_externo,
         p.sets_favor, p.sets_contra,
         e.fecha_hora, e.duracion_minutos,
         eq.id as equipo_id, eq.nombre as equipo_nombre, eq.tipo_liga, eq.categoria,
         c.grupo as competicion_grupo,
         ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre, pa.direccion as pabellon_direccion,
         ae.estado as asistencia_estado, ae.motivo as asistencia_motivo
       from partidos p
       join eventos e on e.id = p.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join competiciones c on c.id = p.competicion_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = ca.pabellon_id
       left join asistencias_evento ae on ae.evento_id = e.id and ae.deportista_id = $2
       where e.equipo_id = any($1::uuid[])
       order by e.fecha_hora asc`,
      [equipoIds, usuarioId ?? null]
    )

    return rows.map((p) => ({
      id: p.id,
      eventoId: p.evento_id,
      rival: p.rival,
      esLocal: p.es_local,
      fechaHora: p.fecha_hora,
      duracionMinutos: p.duracion_minutos,
      estado: p.estado,
      equipoId: p.equipo_id,
      equipoNombre: p.equipo_nombre,
      tipoLiga: p.tipo_liga,
      categoria: p.categoria,
      competicionGrupo: p.competicion_grupo,
      lugar: p.lugar,
      direccion: p.direccion,
      pabellonNombre: p.es_local ? p.pabellon_nombre : null,
      pabellonDireccion: p.es_local ? p.pabellon_direccion : null,
      canchaNombre: p.es_local ? p.cancha_nombre : null,
      origen: p.origen,
      clubIdExterno: p.club_id_externo,
      rivalClubIdExterno: p.rival_club_id_externo,
      respuestaActual:
        p.asistencia_estado && p.asistencia_estado !== 'pendiente'
          ? { estado: p.asistencia_estado, motivo: p.asistencia_motivo }
          : null,
      setsFavor: p.sets_favor,
      setsContra: p.sets_contra,
    }))
  }, usuarioId)
}
