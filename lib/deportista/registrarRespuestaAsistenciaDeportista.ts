import { conTransaccion } from '@/lib/db/conTransaccion'

export type EstadoAsistenciaDeportista = 'pendiente' | 'confirmado' | 'rechazado'

export type RespuestaAsistenciaDeportista = {
  id: string
  eventoId: string
  estado: EstadoAsistenciaDeportista
  motivo: string | null
  respondidoEn: string
}

export type ResultadoRespuestaAsistencia =
  | { ok: true; respuesta: RespuestaAsistenciaDeportista }
  | { ok: false; error: string }

/**
 * Registra o actualiza la respuesta de asistencia de un deportista a un
 * evento (entrenamiento o partido) — issue #432 (`setAttendanceResponse`).
 * Un único `INSERT ... ON CONFLICT` sobre la unicidad ya existente
 * `(evento_id, deportista_id)` (issue #431) cubre alta y actualización con la
 * misma función, sin duplicar la comprobación de pertenencia al equipo.
 *
 * `asistencias_evento` tiene RLS deny-all (issue #431, mismo criterio que
 * `competiciones`/`clasificaciones` de la #356): la única barrera de
 * permisos real es esta comprobación en código — el evento debe pertenecer
 * a un equipo donde el propio llamante (`usuarioId`) tiene alta activa
 * como deportista. `deportista_id` en `asistencias_evento` referencia
 * `usuarios(id)`, no `personas(id)` (ver `docs/DATABASE.md`), así que se
 * compara directamente con `usuarioId`.
 */
export async function registrarRespuestaAsistenciaDeportista(
  usuarioId: string,
  eventoId: string,
  estado: EstadoAsistenciaDeportista,
  motivo: string | null = null
): Promise<ResultadoRespuestaAsistencia> {
  return conTransaccion(async (client) => {
    const { rows: autorizacion } = await client.query(
      `select 1
         from eventos e
         join equipo_deportistas ej on ej.equipo_id = e.equipo_id
         join usuarios u on u.persona_id = ej.persona_id
        where e.id = $1 and u.id = $2 and ej.fecha_baja is null`,
      [eventoId, usuarioId]
    )
    if (autorizacion.length === 0) {
      return { ok: false, error: 'No perteneces al equipo de este evento' }
    }

    const { rows } = await client.query(
      `insert into asistencias_evento (evento_id, deportista_id, estado, motivo, respondido_en)
       values ($1, $2, $3, $4, now())
       on conflict (evento_id, deportista_id)
       do update set estado = excluded.estado, motivo = excluded.motivo, respondido_en = excluded.respondido_en
       returning id, evento_id, estado, motivo, respondido_en`,
      [eventoId, usuarioId, estado, motivo]
    )

    const fila = rows[0]
    return {
      ok: true,
      respuesta: {
        id: fila.id,
        eventoId: fila.evento_id,
        estado: fila.estado,
        motivo: fila.motivo,
        respondidoEn: fila.respondido_en,
      },
    }
  }, usuarioId)
}
