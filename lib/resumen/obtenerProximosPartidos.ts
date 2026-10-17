import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { textoLugarPartido } from '@/lib/partidos/lugarPartido'
import { TEXTO_FECHA_POR_CONFIRMAR } from '@/lib/partidos/fechaPorConfirmar'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'

// fecha_hora (timestamptz) llega como texto — lib/db/pool.ts.
type FilaProximoPartido = {
  id: string
  rival: string
  es_local: boolean
  lugar: string | null
  fecha_por_confirmar: boolean
  fecha_hora: string
  equipo_nombre: string
  tipo_liga: string | null
  cancha_nombre: string | null
  pabellon_nombre: string | null
  posicion_propia: number | null
  posicion_rival: number | null
}

export type ProximoPartido = {
  id: string
  diaSemanaCorta: string
  diaNumero: string
  mesCorto: string
  hora: string
  equipoNombre: string
  rival: string
  /** Feature #799: posición de cada equipo al comenzar el partido (`textoEnfrentamiento`). */
  posicionPropia: number | null
  posicionRival: number | null
  instalacion: string | null
  tipoLiga: string | null
  /**
   * Día del partido en la zona del club (YYYY-MM-DD) — la fila enlaza a su
   * semana en el módulo Partidos (feature #755; antes, issue #385, a la
   * ficha de la temporada), donde vive la gestión del partido.
   */
  fecha: string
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
      return { filas: [] as FilaProximoPartido[], error: 'Solo un administrador puede ver esto' }
    }

    const { rows: filas } = await client.query<FilaProximoPartido>(
      `select
         p.id, p.rival, p.es_local, p.lugar, p.fecha_por_confirmar, p.posicion_propia, p.posicion_rival,
         e.fecha_hora,
         eq.nombre as equipo_nombre, eq.tipo_liga,
         ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre
       from partidos p
       join eventos e on e.id = p.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = coalesce(ca.pabellon_id, e.pabellon_id)
       where e.fecha_hora >= now() and p.estado <> 'cancelado'
       order by e.fecha_hora asc
       limit 2`
    )

    return { filas, error: null as string | null }
  }, usuarioId)

  if (datos.error) {
    return { partidos: [], error: datos.error }
  }

  const partidos: ProximoPartido[] = datos.filas.map((p) => {
    const fecha = new Date(p.fecha_hora)
    // Feature #689/#743: sin programar, la caja muestra la fecha de su
    // jornada y la hora es "Fecha y hora por confirmar".
    const porConfirmar: boolean = p.fecha_por_confirmar
    const diaSemanaCorta = fecha.toLocaleDateString('es-ES', { weekday: 'short', timeZone: 'Europe/Madrid' }).slice(0, 3).toUpperCase()
    const diaNumero = fecha.toLocaleDateString('es-ES', { day: '2-digit', timeZone: 'Europe/Madrid' })
    const mesCorto = fecha.toLocaleDateString('es-ES', { month: 'short', timeZone: 'Europe/Madrid' }).slice(0, 3).toUpperCase()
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
      posicionPropia: p.posicion_propia,
      posicionRival: p.posicion_rival,
      instalacion,
      tipoLiga: p.tipo_liga,
      fecha: fechaHoyEnZonaClub(fecha).fechaISO,
    }
  })

  return { partidos, error: null }
}
