import type { PoolClient } from 'pg'
import { conTransaccionSistema } from './db/conTransaccion'
import { asignarCierrePendiente, referenciaDeSesion, requiereChecklist } from './pabellones/cierrePabellon'
import { avisarIncidenciasBalones, sincronizarBalonesSesion } from './pabellones/incidenciasBalones'

export const COMENTARIO_CIERRE_AUTOMATICO =
  'Sesión finalizada automáticamente por el sistema al superarse 60 minutos desde la hora de finalización ' +
  'sin registrarse manualmente. No se ha podido verificar la cantidad de balones que deja la sesión al acabar.'

/**
 * Cierra las sesiones 'pendiente'/'en_curso' cuya hora de finalización
 * (fecha_hora + duracion_minutos) quedó hace más de 60 minutos, dejando
 * constancia en historial_cierres_automaticos (issue #32). El UPDATE con
 * WHERE estado IN (...) es atómico frente a un cierre manual simultáneo:
 * si el entrenador ya finalizó la sesión, deja de cumplir la condición y
 * no genera fila de histórico ni se vuelve a tocar en corridas siguientes.
 * Proceso sin usuario: camino de sistema (feature #583).
 */
export async function cerrarSesionesVencidas(): Promise<string[]> {
  const { cerradas, incidenciaIds } = await conTransaccionSistema(async (client) => {
    const { rows } = await client.query<{ sesion_id: string }>(
      `with cerradas as (
         update sesiones s
            set estado = 'finalizada'
           from eventos e
          where e.id = s.evento_id
            and s.estado in ('pendiente', 'en_curso')
            and e.fecha_hora + (e.duracion_minutos * interval '1 minute') < now() - interval '60 minutes'
          returning s.id
       )
       insert into historial_cierres_automaticos (sesion_id, comentario)
       select id, $1 from cerradas
       returning sesion_id`,
      [COMENTARIO_CIERRE_AUTOMATICO]
    )
    const cerradas = rows.map((fila) => fila.sesion_id)

    // Feature #450: si el cierre automático deja un pabellón con checklist sin
    // nadie que la haya hecho y sin actividad abierta, queda pendiente del
    // responsable de la sesión que acababa más tarde. No bloquea nada.
    const { rows: porFin } = await client.query<{ sesion_id: string; responsable_id: string | null }>(
      `select s.id as sesion_id, coalesce(s.entrenador_real_id, s.entrenador_asignado_id) as responsable_id
         from sesiones s join eventos e on e.id = s.evento_id
        where s.id = any($1::uuid[])
        order by e.fecha_hora + coalesce(e.duracion_minutos, 0) * interval '1 minute' desc`,
      [cerradas]
    )
    for (const { sesion_id, responsable_id } of porFin) {
      if (!responsable_id) continue
      const ref = await referenciaDeSesion(client, sesion_id)
      if (ref && (await requiereChecklist(client, ref, {})).requiere) await asignarCierrePendiente(client, ref, responsable_id)
    }

    return { cerradas, incidenciaIds: await sincronizarBalonesInicio(client, cerradas) }
  })

  avisarIncidenciasBalones(incidenciaIds)
  return cerradas
}

/**
 * Bugfix #887: la incidencia de lo que faltaba al iniciar se abre al cerrar
 * el entrenamiento; si lo cierra el sistema, también. Solo las sesiones en
 * las que el entrenador llegó a contar (`balones_recibidos_confirmado`). Los
 * perdidos (`fin`) no: el cierre automático no los verifica. Un
 * entrenamiento fusionado (issue #261) se sincroniza una vez, sumando la
 * pareja del mismo día como al finalizarlo a mano.
 */
async function sincronizarBalonesInicio(
  client: PoolClient,
  sesionIds: string[]
): Promise<Array<string | null>> {
  if (sesionIds.length === 0) return []
  const { rows } = await client.query<{ sesion_id: string; pareja_id: string | null }>(
    `select s.id as sesion_id, pareja.id as pareja_id
       from sesiones s
       join eventos e on e.id = s.evento_id
       left join horarios_planificados h on h.id = e.horario_planificado_id
       left join lateral (
         select s2.id
           from sesiones s2
           join eventos e2 on e2.id = s2.evento_id
          where h.fusionado_con_id is not null
            and e2.horario_planificado_id = h.fusionado_con_id
            and e2.fecha_hora >= ((e.fecha_hora at time zone zona_horaria_club())::date::timestamp at time zone zona_horaria_club())
            and e2.fecha_hora < (((e.fecha_hora at time zone zona_horaria_club())::date + 1)::timestamp at time zone zona_horaria_club())
          limit 1
       ) pareja on true
      where s.id = any($1::uuid[]) and s.balones_recibidos_confirmado
      order by s.id`,
    [sesionIds]
  )

  const ids: Array<string | null> = []
  const sincronizadas = new Set<string>()
  for (const { sesion_id, pareja_id } of rows) {
    if (sincronizadas.has(sesion_id)) continue
    sincronizadas.add(sesion_id)
    if (pareja_id) sincronizadas.add(pareja_id)
    // Un fallo en la incidencia de una sesión no deshace el cierre de las demás.
    await client.query('savepoint incidencia_balones')
    try {
      ids.push(await sincronizarBalonesSesion(client, { sesionId: sesion_id, parejaId: pareja_id, origen: 'inicio' }))
      await client.query('release savepoint incidencia_balones')
    } catch (error) {
      await client.query('rollback to savepoint incidencia_balones')
      console.error(`[cierre automático] incidencia de balones de la sesión ${sesion_id} falló (${(error as Error)?.name ?? 'Error'})`)
    }
  }
  return ids
}
