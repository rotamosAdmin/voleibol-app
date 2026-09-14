import type { PoolClient } from 'pg'

/**
 * Issue #259: enlaza dos horarios_planificados recién relacionados como un
 * único entrenamiento fusionado. Se guarda en ambos lados (columna
 * autorreferenciada `fusionado_con_id`) para que cualquiera de los dos pueda
 * encontrar a su pareja sin depender de cuál se creó/editó primero.
 *
 * Esto NO fusiona las canchas como recurso — cada horario conserva su propio
 * cancha_id; son dos pistas físicamente independientes que se presentan como
 * un único entrenamiento (ver comentario de la migración y
 * docs/TODO.md "Sugerir dividir canchas fusionadas...").
 *
 * Límite conocido del MVP: si `parejaId` ya está fusionado con un tercer
 * horario distinto de `horarioId`, esta llamada no lo desengancha de él — se
 * asume que un mismo equipo no dobla su horario en tres canchas simultáneas
 * del mismo pabellón, caso que además la UI ya descarta (solo se ofrece
 * fusión cuando hay exactamente un conflicto 'equipo').
 */
export async function fusionarHorarios(client: PoolClient, horarioId: string, parejaId: string): Promise<void> {
  await client.query('update horarios_planificados set fusionado_con_id = $1 where id = $2', [parejaId, horarioId])
  await client.query('update horarios_planificados set fusionado_con_id = $1 where id = $2', [horarioId, parejaId])
}

/**
 * Aplica al guardar la edición de un horario ya existente: compara la pareja
 * de fusión anterior con la que se pide ahora (`null` si el admin elige
 * "independiente" o ya no hay conflicto 'equipo').
 *
 * - Si cambia de pareja (o se quita), rompe el enlace del lado antiguo.
 * - Si hay pareja nueva distinta de la anterior, la enlaza en ambos sentidos.
 */
export async function actualizarFusionHorario(
  client: PoolClient,
  horarioId: string,
  parejaNuevaId: string | null
): Promise<void> {
  const { rows } = await client.query<{ fusionado_con_id: string | null }>(
    'select fusionado_con_id from horarios_planificados where id = $1',
    [horarioId]
  )
  const parejaAnteriorId = rows[0]?.fusionado_con_id ?? null

  if (parejaAnteriorId === parejaNuevaId) return

  if (parejaAnteriorId) {
    await client.query('update horarios_planificados set fusionado_con_id = null where id = $1', [parejaAnteriorId])
  }

  await client.query('update horarios_planificados set fusionado_con_id = $1 where id = $2', [
    parejaNuevaId,
    horarioId,
  ])

  if (parejaNuevaId) {
    await client.query('update horarios_planificados set fusionado_con_id = $1 where id = $2', [
      horarioId,
      parejaNuevaId,
    ])
  }
}
