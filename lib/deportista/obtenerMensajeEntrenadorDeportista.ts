import { conTransaccion } from '@/lib/db/conTransaccion'

export type MensajeEntrenadorDeportista = {
  id: string
  equipoId: string
  titulo: string
  contenido: string
  publicadoEn: string
  expiraEn: string | null
  entrenadorNombre: string | null
}

/**
 * Mensaje vigente más reciente del cuerpo técnico para cualquiera de los
 * equipos del deportista (issue #432, `getCoachMessage`) — primer
 * consumidor real de `mensajes_equipo` (issue #431: tabla creada sin
 * interfaz ni Server Actions todavía). Vigencia con el mismo criterio que
 * la CHECK de la tabla (`expira_en is null or expira_en > publicado_en`):
 * `activo`, ya publicado y, si tiene `expira_en`, que no haya pasado.
 */
export async function obtenerMensajeEntrenadorDeportista(
  equipoIds: string[],
  usuarioId?: string
): Promise<MensajeEntrenadorDeportista | null> {
  if (equipoIds.length === 0) return null

  return conTransaccion(async (client) => {
    const { rows } = await client.query(
      `select m.id, m.equipo_id, m.titulo, m.contenido, m.publicado_en, m.expira_en,
              per.nombre as entrenador_nombre
         from mensajes_equipo m
         left join usuarios u on u.id = m.entrenador_id
         left join personas per on per.id = u.persona_id
        where m.equipo_id = any($1::uuid[])
          and m.activo = true
          and m.publicado_en <= now()
          and (m.expira_en is null or m.expira_en > now())
        order by m.publicado_en desc
        limit 1`,
      [equipoIds]
    )
    if (rows.length === 0) return null

    const m = rows[0]
    return {
      id: m.id,
      equipoId: m.equipo_id,
      titulo: m.titulo,
      contenido: m.contenido,
      publicadoEn: m.publicado_en,
      expiraEn: m.expira_en,
      entrenadorNombre: m.entrenador_nombre,
    }
  }, usuarioId)
}
