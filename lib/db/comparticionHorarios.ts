import type { PoolClient } from 'pg'
import { ErrorDeNegocio } from '@/lib/actions/erroresBD'

/**
 * Feature #827: enlaza (o desenlaza) un horario planificado con el de otro
 * equipo con el que comparte entrenamiento — `compartido_con_id`, en ambos
 * sentidos, como `fusionado_con_id` (lib/db/fusionHorarios.ts). Se llama
 * después de insertar o actualizar el horario, con la pareja que se quiere
 * (`null` = ninguna).
 *
 * Vuelve a comprobar en el servidor lo mismo que `parejaCompartible()`
 * (lib/comparticionHorarios.ts): otro equipo, misma cancha, día, hora y
 * duración, y la pareja sin compartir con un tercero. Si no se cumple lanza
 * un error: la transacción del llamante se deshace entera.
 *
 * Si el horario ya compartía con otro y cambia (o deja de compartir, p. ej.
 * porque se ha movido de franja), la pareja anterior queda libre.
 */
export async function actualizarComparticionHorario(
  client: PoolClient,
  horarioId: string,
  parejaNuevaId: string | null
): Promise<void> {
  const { rows } = await client.query<{ compartido_con_id: string | null }>(
    'select compartido_con_id from horarios_planificados where id = $1',
    [horarioId]
  )
  const parejaAnteriorId = rows[0]?.compartido_con_id ?? null

  if (parejaNuevaId) {
    const { rows: validos } = await client.query<{ ok: boolean }>(
      `select (p.equipo_id <> h.equipo_id
               and p.cancha_id = h.cancha_id
               and p.dia_semana = h.dia_semana
               and p.hora_inicio = h.hora_inicio
               and p.duracion_minutos = h.duracion_minutos
               and (p.compartido_con_id is null or p.compartido_con_id = h.id)) as ok
         from horarios_planificados h, horarios_planificados p
        where h.id = $1 and p.id = $2`,
      [horarioId, parejaNuevaId]
    )
    if (!validos[0]?.ok) {
      throw new ErrorDeNegocio('Solo se puede compartir con el horario de otro equipo en la misma cancha, día, hora y duración.')
    }
  }

  if (parejaAnteriorId && parejaAnteriorId !== parejaNuevaId) {
    await client.query('update horarios_planificados set compartido_con_id = null where id = $1', [parejaAnteriorId])
  }
  if (parejaAnteriorId === parejaNuevaId) return

  await client.query('update horarios_planificados set compartido_con_id = $1 where id = $2', [parejaNuevaId, horarioId])
  if (parejaNuevaId) {
    await client.query('update horarios_planificados set compartido_con_id = $1 where id = $2', [horarioId, parejaNuevaId])
  }
}
