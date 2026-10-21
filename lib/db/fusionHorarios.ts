import type { PoolClient } from 'pg'
import { construirFechaHora, fechaHoyEnZonaClub, sumarDias } from '@/lib/zonaHoraria'
import { zonaClubDe } from '@/lib/club'

/**
 * Issue #259: enlaza dos horarios_planificados recién relacionados como un
 * único entrenamiento fusionado. Se guarda en ambos lados (columna
 * autorreferenciada `fusionado_con_id`) para que cualquiera de los dos pueda
 * encontrar a su pareja sin depender de cuál se creó/editó primero.
 *
 * Esto NO fusiona las canchas como recurso — cada horario conserva su propio
 * cancha_id; son dos pistas físicamente independientes que se presentan como
 * un único entrenamiento (ver comentario de la migración y
 * issue #930).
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
 * Issue #541: consecuencia directa de que la issue #540 permita materializar
 * una ocurrencia (evento + sesión) semanas antes de su fecha, al confirmar o
 * rechazar asistencia un deportista — sin esto, cambiar el
 * `entrenador_habitual_id` de una plantilla dejaría "huérfana" (con el
 * entrenador antiguo) cualquier sesión que ya se hubiera materializado por
 * adelantado. Se llama después de cualquier cambio a `entrenador_habitual_id`
 * (mismos call-sites que `sincronizarEntrenadorFusion`, después de ella para
 * ver ya el enlace de fusión actualizado) y, si el horario tiene pareja,
 * propaga también a las sesiones futuras de esta.
 *
 * Alcance deliberadamente distinto del de la sesión de HOY
 * (`sincronizar_entrenador_sesion_planificada_hoy`, `lib/actions/horarios.ts`,
 * issues #71/#79): solo toca sesiones de días estrictamente posteriores a
 * hoy — la de hoy sigue su propio mecanismo, con su propio aviso de
 * conflicto (`ModalConflictoEntrenadorHabitual`). Y solo sincroniza
 * `entrenador_asignado_id`/`entrenador_real_id` juntos cuando ninguno de los
 * dos difería ya entre sí (sin reasignación manual previa vía
 * `reasignar_sesion`, alcanzable desde la ficha de sesión del entrenador sin
 * esperar al día); si una sesión futura ya fue reasignada a un tercero, esa
 * reasignación se conserva tal cual, sin preguntar — a diferencia de hoy, no
 * hay aquí un momento natural en el que preguntarle al admin por cada sesión
 * futura afectada.
 */
export async function propagarEntrenadorASesionesFuturas(
  client: PoolClient,
  horarioId: string,
  entrenadorId: string
): Promise<void> {
  const zona = await zonaClubDe(client)
  const { fechaISO } = fechaHoyEnZonaClub(zona)
  const desde = construirFechaHora(zona, sumarDias(fechaISO, 1), '00:00')

  const propagar = (id: string) =>
    client.query(
      `update sesiones s
          set entrenador_asignado_id = $1,
              entrenador_real_id = $1
         from eventos e
        where s.evento_id = e.id
          and e.horario_planificado_id = $2
          and e.fecha_hora >= $3
          and s.estado = 'pendiente'
          and s.entrenador_real_id is not distinct from s.entrenador_asignado_id`,
      [entrenadorId, id, desde]
    )

  await propagar(horarioId)

  const { rows } = await client.query<{ fusionado_con_id: string | null }>(
    'select fusionado_con_id from horarios_planificados where id = $1',
    [horarioId]
  )
  const parejaId = rows[0]?.fusionado_con_id ?? null
  if (parejaId) await propagar(parejaId)
}

/** Una ocurrencia de un horario: la que cancela/deshace el cuadrante. */
export type OcurrenciaHorario =
  | { modo: 'sesion'; sesionId: string }
  | { modo: 'ocurrencia'; horarioId: string; fecha: string }

async function horarioYFechaDeSesion(client: PoolClient, sesionId: string): Promise<{ horarioId: string; fecha: string } | null> {
  const { rows } = await client.query<{ horario_id: string | null; fecha: string }>(
    `select e.horario_planificado_id as horario_id, (e.fecha_hora at time zone zona_horaria_club())::date::text as fecha
       from sesiones s
       join eventos e on e.id = s.evento_id
      where s.id = $1`,
    [sesionId]
  )
  const fila = rows[0]
  return fila?.horario_id ? { horarioId: fila.horario_id, fecha: fila.fecha } : null
}

async function parejaDeHorario(client: PoolClient, horarioId: string): Promise<string | null> {
  const { rows } = await client.query<{ fusionado_con_id: string | null }>(
    'select fusionado_con_id from horarios_planificados where id = $1',
    [horarioId]
  )
  return rows[0]?.fusionado_con_id ?? null
}

async function sesionDeOcurrencia(client: PoolClient, horarioId: string, fecha: string): Promise<string | null> {
  const { rows } = await client.query<{ id: string }>(
    `select s.id
       from sesiones s
       join eventos e on e.id = s.evento_id
      where e.horario_planificado_id = $1
        and e.fecha_hora >= ($2::date::timestamp at time zone zona_horaria_club())
        and e.fecha_hora < (($2::date + 1)::timestamp at time zone zona_horaria_club())
      limit 1`,
    [horarioId, fecha]
  )
  return rows[0]?.id ?? null
}

/**
 * Sesión de la otra pista de un entrenamiento fusionado (issue #261), el
 * mismo día. `null` si no está fusionada o si la pareja aún no se ha
 * materializado (entonces se trata como una sesión normal). Se calcula
 * siempre aquí, nunca se recibe del cliente (techdebt #893).
 */
export async function idSesionPareja(client: PoolClient, sesionId: string): Promise<string | null> {
  const ocurrencia = await horarioYFechaDeSesion(client, sesionId)
  if (!ocurrencia) return null
  const parejaId = await parejaDeHorario(client, ocurrencia.horarioId)
  return parejaId ? sesionDeOcurrencia(client, parejaId, ocurrencia.fecha) : null
}

/**
 * Como `idSesionPareja`, para el cuadrante: si la pareja aún no está
 * materializada, devuelve su ocurrencia (horario + fecha), que también se
 * cancela/deshace.
 */
export async function ocurrenciaPareja(client: PoolClient, objetivo: OcurrenciaHorario): Promise<OcurrenciaHorario | null> {
  const ocurrencia =
    objetivo.modo === 'sesion'
      ? await horarioYFechaDeSesion(client, objetivo.sesionId)
      : { horarioId: objetivo.horarioId, fecha: objetivo.fecha }
  if (!ocurrencia) return null
  const parejaId = await parejaDeHorario(client, ocurrencia.horarioId)
  if (!parejaId) return null
  const sesionId = await sesionDeOcurrencia(client, parejaId, ocurrencia.fecha)
  return sesionId ? { modo: 'sesion', sesionId } : { modo: 'ocurrencia', horarioId: parejaId, fecha: ocurrencia.fecha }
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
