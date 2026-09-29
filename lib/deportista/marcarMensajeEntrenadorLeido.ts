import { conTransaccion } from '@/lib/db/conTransaccion'

/**
 * Marca un mensaje del entrenador como leído por el deportista que llama
 * (issue #440, tabla `mensajes_equipo_lecturas`). `INSERT ... ON CONFLICT`
 * sobre `(mensaje_id, usuario_id)`: si ya estaba marcado, no hace nada
 * (`leido_en` conserva la primera lectura).
 *
 * `mensajes_equipo_lecturas` tiene RLS deny-all, mismo criterio que
 * `asistencias_evento`/`mensajes_equipo`: la comprobación de que el
 * mensaje pertenece a un equipo donde el llamante tiene alta activa es la
 * única barrera de permisos real — sin ella, cualquier usuario autenticado
 * podría marcar como leído un mensaje de un equipo ajeno.
 *
 * Desde la issue #507 (modelo N:M), un mensaje puede tener más de un
 * equipo destinatario: basta con que el llamante pertenezca a alguno de
 * ellos.
 */
export async function marcarMensajeEntrenadorLeido(usuarioId: string, mensajeId: string): Promise<void> {
  await conTransaccion(async (client) => {
    const { rows: autorizacion } = await client.query(
      `select 1
         from mensajes_equipo_destinatarios d
         join equipo_deportistas ej on ej.equipo_id = d.equipo_id
         join usuarios u on u.persona_id = ej.persona_id
        where d.mensaje_id = $1 and u.id = $2 and ej.fecha_baja is null`,
      [mensajeId, usuarioId]
    )
    if (autorizacion.length === 0) return

    await client.query(
      `insert into mensajes_equipo_lecturas (mensaje_id, usuario_id)
       values ($1, $2)
       on conflict (mensaje_id, usuario_id) do nothing`,
      [mensajeId, usuarioId]
    )
  }, usuarioId)
}
