import type { PoolClient } from 'pg'
import { construirFechaHora, sumarDias } from '@/lib/zonaHoraria'

export type FilaHistorial = {
  id: string
  fecha_hora: string
  equipo_nombre: string | null
  /** Feature #587: reasignación de un partido (no de un entrenamiento). */
  es_partido: boolean
  anterior_id: string | null
  anterior_nombre: string | null
  nuevo_nombre: string | null
  reasignado_por_nombre: string | null
}

/**
 * Reasignaciones entre `desde` y `hasta` (días en la zona del club, ambos
 * incluidos), la más reciente primero. Con `entrenadorId`, solo las que cede
 * o recibe ese entrenador.
 */
export async function obtenerHistorialReasignaciones(
  client: PoolClient,
  { zona, desde, hasta, entrenadorId }: { zona: string; desde: string; hasta: string; entrenadorId: string | null }
): Promise<FilaHistorial[]> {
  const { rows } = await client.query<FilaHistorial>(
    `select
       hr.id, hr.fecha_hora,
       eq.nombre as equipo_nombre, (hr.partido_id is not null) as es_partido,
       ant.id as anterior_id, antp.nombre as anterior_nombre,
       nuep.nombre as nuevo_nombre,
       reap.nombre as reasignado_por_nombre
     from historial_reasignaciones hr
     left join equipos eq on eq.id = hr.equipo_id
     left join usuarios ant on ant.id = hr.entrenador_anterior_id
     left join personas antp on antp.id = ant.persona_id
     left join usuarios nue on nue.id = hr.entrenador_nuevo_id
     left join personas nuep on nuep.id = nue.persona_id
     left join usuarios rea on rea.id = hr.reasignado_por
     left join personas reap on reap.id = rea.persona_id
     where hr.fecha_hora >= $1 and hr.fecha_hora < $2
       and ($3::uuid is null or hr.entrenador_anterior_id = $3 or hr.entrenador_nuevo_id = $3)
     order by hr.fecha_hora desc`,
    [construirFechaHora(zona, desde, '00:00'), construirFechaHora(zona, sumarDias(hasta, 1), '00:00'), entrenadorId]
  )
  return rows
}
