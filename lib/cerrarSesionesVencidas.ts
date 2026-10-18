import { conTransaccionSistema } from './db/conTransaccion'
import { asignarCierrePendiente, referenciaDeSesion, requiereChecklist } from './pabellones/cierrePabellon'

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
  return conTransaccionSistema(async (client) => {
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

    // Feature #450: si el cierre automático deja un pabellón con checklist sin
    // nadie que la haya hecho y sin actividad abierta, queda pendiente del
    // responsable de la sesión que acababa más tarde. No bloquea nada.
    const { rows: porFin } = await client.query<{ sesion_id: string; responsable_id: string | null }>(
      `select s.id as sesion_id, coalesce(s.entrenador_real_id, s.entrenador_asignado_id) as responsable_id
         from sesiones s join eventos e on e.id = s.evento_id
        where s.id = any($1::uuid[])
        order by e.fecha_hora + coalesce(e.duracion_minutos, 0) * interval '1 minute' desc`,
      [rows.map((fila) => fila.sesion_id)]
    )
    for (const { sesion_id, responsable_id } of porFin) {
      if (!responsable_id) continue
      const ref = await referenciaDeSesion(client, sesion_id)
      if (ref && (await requiereChecklist(client, ref, {})).requiere) await asignarCierrePendiente(client, ref, responsable_id)
    }

    return rows.map((fila) => fila.sesion_id)
  })
}
