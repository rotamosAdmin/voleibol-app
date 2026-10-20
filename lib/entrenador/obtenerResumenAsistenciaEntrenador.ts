import { conTransaccion } from '@/lib/db/conTransaccion'
import { fechaHoyEnZonaClub, construirFechaHora, sumarDias } from '@/lib/zonaHoraria'
import { obtenerZonaClub } from '@/lib/club'

export type AsistenciaEventoHoy = {
  eventoId: string
  tipo: string
  fechaHora: string
  equipoId: string
  equipoNombre: string
  confirmados: number
  noAsisten: number
  pendientes: number
  totalRoster: number
}

export type ResumenAsistenciaEntrenador = {
  confirmadas: number
  noAsisten: number
  pendientes: number
  eventos: AsistenciaEventoHoy[]
}

/**
 * Resumen de asistencia de hoy (issue #508, `getAttendanceSummary`) para los
 * equipos indicados (equipos del entrenador, ya resueltos por el llamante —
 * mismo patrón que `obtenerClasificaciones(equipoIds, ...)`). Se excluyen los
 * eventos con `estado = 'cancelado'` (nada que asistir). `asistencias_evento`
 * no siembra una fila 'pendiente' al crear el evento (issue #431/#432): solo
 * existe fila cuando alguien ya respondió, así que "pendientes" se calcula
 * como el roster activo del equipo (`equipo_deportistas.fecha_baja is null`)
 * menos quienes ya tienen una fila de respuesta para ese evento concreto.
 *
 * Feature #546: en un partido con convocatoria generada, el roster es solo
 * el de las convocadas (con alta activa); al guardarla ya se borraron las
 * respuestas de quien quedó fuera.
 */
export async function obtenerResumenAsistenciaEntrenador(
  equipoIds: string[],
  usuarioId: string
): Promise<ResumenAsistenciaEntrenador> {
  if (equipoIds.length === 0) return { confirmadas: 0, noAsisten: 0, pendientes: 0, eventos: [] }

  const zona = await obtenerZonaClub()
  const { fechaISO } = fechaHoyEnZonaClub(zona)
  const inicioHoy = construirFechaHora(zona, fechaISO, '00:00')
  const inicioManana = construirFechaHora(zona, sumarDias(fechaISO, 1), '00:00')

  return conTransaccion(async (client) => {
    const { rows: eventos } = await client.query<{
      id: string
      tipo: string
      fecha_hora: string
      equipo_id: string
      equipo_nombre: string
    }>(
      `select e.id, e.tipo, e.fecha_hora, eq.id as equipo_id, eq.nombre as equipo_nombre
         from eventos e
         join equipos eq on eq.id = e.equipo_id
        where e.equipo_id = any($1::uuid[])
          and e.fecha_hora >= $2 and e.fecha_hora < $3
          and e.estado <> 'cancelado'
          and not exists (select 1 from partidos p where p.evento_id = e.id and p.fecha_por_confirmar)
        order by e.fecha_hora`,
      [equipoIds, inicioHoy, inicioManana]
    )

    if (eventos.length === 0) return { confirmadas: 0, noAsisten: 0, pendientes: 0, eventos: [] }

    const { rows: roster } = await client.query<{ equipo_id: string; total: string }>(
      `select equipo_id, count(*) as total
         from equipo_deportistas
        where equipo_id = any($1::uuid[]) and fecha_baja is null
        group by equipo_id`,
      [equipoIds]
    )
    const rosterPorEquipo = new Map(roster.map((r) => [r.equipo_id, Number(r.total)]))

    const idsEventos = eventos.map((e) => e.id)
    const { rows: convocadas } = await client.query<{ evento_id: string; total: string }>(
      `select p.evento_id, count(ed.persona_id) as total
         from partidos p
         join eventos e on e.id = p.evento_id
         left join convocatorias_partido cp on cp.partido_id = p.id
         left join equipo_deportistas ed
                on ed.equipo_id = e.equipo_id and ed.persona_id = cp.deportista_id and ed.fecha_baja is null
        where p.evento_id = any($1::uuid[]) and p.convocatoria_generada_en is not null
        group by p.evento_id`,
      [idsEventos]
    )
    const convocadasPorEvento = new Map(convocadas.map((c) => [c.evento_id, Number(c.total)]))

    // Solo las respuestas de la plantilla del equipo, igual que el total:
    // una convocada puntual de otro equipo (feature #630) también responde,
    // pero no cuenta en la asistencia del equipo que la convoca.
    const { rows: respuestas } = await client.query<{ evento_id: string; estado: string; total: string }>(
      `select a.evento_id, a.estado, count(*) as total
         from asistencias_evento a
         join eventos e on e.id = a.evento_id
         join equipo_deportistas ed on ed.equipo_id = e.equipo_id and ed.persona_id = a.deportista_id and ed.fecha_baja is null
        where a.evento_id = any($1::uuid[])
        group by a.evento_id, a.estado`,
      [idsEventos]
    )

    let confirmadas = 0
    let noAsisten = 0
    let pendientesTotal = 0

    const eventosResumen: AsistenciaEventoHoy[] = eventos.map((e) => {
      const totalRoster = convocadasPorEvento.get(e.id) ?? rosterPorEquipo.get(e.equipo_id) ?? 0
      const delEvento = respuestas.filter((r) => r.evento_id === e.id)
      const confirmados = Number(delEvento.find((r) => r.estado === 'confirmado')?.total ?? 0)
      const noAsistenEvento = Number(delEvento.find((r) => r.estado === 'rechazado')?.total ?? 0)
      const pendientes = Math.max(0, totalRoster - confirmados - noAsistenEvento)

      confirmadas += confirmados
      noAsisten += noAsistenEvento
      pendientesTotal += pendientes

      return {
        eventoId: e.id,
        tipo: e.tipo,
        fechaHora: e.fecha_hora,
        equipoId: e.equipo_id,
        equipoNombre: e.equipo_nombre,
        confirmados,
        noAsisten: noAsistenEvento,
        pendientes,
        totalRoster,
      }
    })

    return { confirmadas, noAsisten, pendientes: pendientesTotal, eventos: eventosResumen }
  }, usuarioId)
}
