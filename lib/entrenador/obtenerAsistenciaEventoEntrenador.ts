import { conTransaccion } from '@/lib/db/conTransaccion'
import type { EstadoAsistenciaDeportista } from '@/lib/deportista/registrarRespuestaAsistenciaDeportista'
import { UUID } from './obtenerMisEquiposEntrenador'

export type AsistenciaJugadora = {
  personaId: string
  nombre: string
  estado: EstadoAsistenciaDeportista
  motivo: string | null
}

/**
 * Lista de jugadoras de un evento con su respuesta de asistencia — detalle
 * del bloque "Asistencia del equipo" (issue #530, mockup
 * public/components/detalleAsistencia.png), cargado bajo demanda al
 * desplegar cada sesión.
 *
 * `asistencias_evento` tiene RLS deny-all (issue #431): la única barrera real
 * es comprobar aquí que el evento es de un equipo del entrenador (principal o
 * secundario, mismo criterio que `obtenerDetalleEquipoEntrenador`). `null` si
 * no lo es — un id mal formado se trata igual, para no hacer fallar el cast a
 * uuid de Postgres.
 *
 * Mismo criterio que `obtenerResumenAsistenciaEntrenador`: el roster activo
 * del equipo (`fecha_baja is null`), y quien no tiene fila de respuesta para
 * este evento cuenta como pendiente (no se siembra al crear el evento).
 * `asistencias_evento.deportista_id` referencia `usuarios(id)`, de ahí el
 * paso por `usuarios.persona_id`.
 */
export async function obtenerAsistenciaEventoEntrenador(usuarioId: string, eventoId: string): Promise<AsistenciaJugadora[] | null> {
  if (!UUID.test(eventoId)) return null

  return conTransaccion(async (client) => {
    const { rows: evento } = await client.query<{ equipo_id: string }>(
      `select e.equipo_id
         from eventos e
         join equipos eq on eq.id = e.equipo_id
        where e.id = $1 and (eq.entrenador_principal_id = $2 or eq.entrenador_secundario_id = $2)`,
      [eventoId, usuarioId]
    )
    if (evento.length === 0) return null

    const { rows } = await client.query<{
      persona_id: string
      nombre: string
      estado: EstadoAsistenciaDeportista | null
      motivo: string | null
    }>(
      `select ej.persona_id, p.nombre, a.estado, a.motivo
         from equipo_deportistas ej
         join personas p on p.id = ej.persona_id
         left join lateral (
           select ae.estado, ae.motivo
             from usuarios u
             join asistencias_evento ae on ae.deportista_id = u.id and ae.evento_id = $2
            where u.persona_id = ej.persona_id
            limit 1
         ) a on true
        where ej.equipo_id = $1 and ej.fecha_baja is null
        order by p.nombre`,
      [evento[0].equipo_id, eventoId]
    )

    return rows.map((r) => ({
      personaId: r.persona_id,
      nombre: r.nombre,
      estado: r.estado ?? 'pendiente',
      motivo: r.motivo,
    }))
  }, usuarioId)
}
