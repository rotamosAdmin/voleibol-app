import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { textoLugarPartido } from '@/lib/partidos/lugarPartido'
import { TEXTO_FECHA_POR_CONFIRMAR } from '@/lib/partidos/fechaPorConfirmar'

export type ProximoPartido = {
  id: string
  diaSemanaCorta: string
  diaNumero: string
  mesCorto: string
  hora: string
  equipoNombre: string
  rival: string
  instalacion: string | null
  tipoLiga: string | null
  /** Temporada del equipo (issue #385) — la fila enlaza a su ficha de temporada, donde vive la gestión del partido (ModalPartido). */
  temporadaId: string
}

/**
 * Próximos dos partidos del club para el bloque "Próximos partidos" del
 * Resumen de Administración (issue #382, épica #377). Mismo criterio
 * admin-only que `obtenerAgendaHoy`/`obtenerOperacionesPendientes`. Se
 * excluyen los partidos `estado = 'cancelado'` — no tiene sentido incluirlos
 * en "los siguientes partidos a jugar". El límite inferior usa `now()` (un
 * instante, no un literal de día) en vez de `construirFechaHora`: la regla
 * de zona horaria de CLAUDE.md aplica a límites de RANGO de día, no a este
 * caso.
 */
export async function obtenerProximosPartidos(usuarioId?: string): Promise<{ partidos: ProximoPartido[]; error: string | null }> {
  if (!usuarioId) {
    return { partidos: [], error: null }
  }

  const datos = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) {
      return { filas: [] as any[], error: 'Solo un administrador puede ver esto' }
    }

    const { rows: filas } = await client.query(
      `select
         p.id, p.rival, p.es_local, p.lugar, p.fecha_por_confirmar,
         e.fecha_hora,
         eq.nombre as equipo_nombre, eq.tipo_liga, eq.temporada_id,
         ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre
       from partidos p
       join eventos e on e.id = p.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = ca.pabellon_id
       where e.fecha_hora >= now() and p.estado <> 'cancelado'
       order by e.fecha_hora asc
       limit 2`
    )

    return { filas, error: null as string | null }
  }, usuarioId)

  if (datos.error) {
    return { partidos: [], error: datos.error }
  }

  const partidos: ProximoPartido[] = datos.filas.map((p: any) => {
    const fecha = new Date(p.fecha_hora)
    // Feature #689: sin fecha real, la caja de fecha queda en blanco ("—").
    const porConfirmar: boolean = p.fecha_por_confirmar
    const diaSemanaCorta = porConfirmar ? '\u00a0' : fecha.toLocaleDateString('es-ES', { weekday: 'short', timeZone: 'Europe/Madrid' }).slice(0, 3).toUpperCase()
    const diaNumero = porConfirmar ? '—' : fecha.toLocaleDateString('es-ES', { day: '2-digit', timeZone: 'Europe/Madrid' })
    const mesCorto = porConfirmar ? '\u00a0' : fecha.toLocaleDateString('es-ES', { month: 'short', timeZone: 'Europe/Madrid' }).slice(0, 3).toUpperCase()
    const hora = porConfirmar ? TEXTO_FECHA_POR_CONFIRMAR : fecha.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })

    const instalacion = textoLugarPartido({
      esLocal: p.es_local,
      pabellonNombre: p.pabellon_nombre,
      canchaNombre: p.cancha_nombre,
      lugar: p.lugar,
    })

    return {
      id: p.id,
      diaSemanaCorta,
      diaNumero,
      mesCorto,
      hora,
      equipoNombre: p.equipo_nombre,
      rival: p.rival,
      instalacion,
      tipoLiga: p.tipo_liga,
      temporadaId: p.temporada_id,
    }
  })

  return { partidos, error: null }
}
