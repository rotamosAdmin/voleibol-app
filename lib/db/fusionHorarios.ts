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

/**
 * Issue #261: mientras dos horarios estén fusionados se comportan como un
 * único entrenamiento, así que comparten `entrenador_habitual_id` — se
 * llama después de cualquier cambio a ese campo (y después de
 * `fusionarHorarios`/`actualizarFusionHorario`, para que ya vea el enlace
 * actualizado) y, si el horario tiene pareja, replica el valor sin volver a
 * preguntar (la pregunta de "quién se queda" solo ocurre una vez, al
 * fusionar por primera vez — ver `lib/decisionFusionHorarios.ts`).
 */
export async function sincronizarEntrenadorFusion(
  client: PoolClient,
  horarioId: string,
  entrenadorId: string
): Promise<void> {
  const { rows } = await client.query<{ fusionado_con_id: string | null }>(
    'select fusionado_con_id from horarios_planificados where id = $1',
    [horarioId]
  )
  const parejaId = rows[0]?.fusionado_con_id ?? null
  if (!parejaId) return

  await client.query('update horarios_planificados set entrenador_habitual_id = $1 where id = $2', [
    entrenadorId,
    parejaId,
  ])
}

/**
 * Issue #261: deshace una fusión (issue #259) — única forma de que dos
 * horarios que se comportaban como un único entrenamiento vuelvan a ser
 * independientes. El entrenador se queda tal cual estaba en cada uno (ya
 * sincronizado mientras estuvieron fusionados), así que a partir de aquí
 * cada horario vuelve a ser editable por separado, entrenador incluido.
 */
export async function dividirFusionHorario(client: PoolClient, horarioId: string): Promise<void> {
  const { rows } = await client.query<{ fusionado_con_id: string | null }>(
    'select fusionado_con_id from horarios_planificados where id = $1',
    [horarioId]
  )
  const parejaId = rows[0]?.fusionado_con_id ?? null
  if (!parejaId) return

  await client.query('update horarios_planificados set fusionado_con_id = null where id = $1', [horarioId])
  await client.query('update horarios_planificados set fusionado_con_id = null where id = $1', [parejaId])
}
