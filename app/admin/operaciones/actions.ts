'use server'

import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'

export type ResultadoOperaciones = { ok: true } | { ok: false; error: string }

export type HistorialResponsableOperacion = {
  id: string
  areaAnterior: string | null
  areaNueva: string | null
  responsableAnteriorNombre: string | null
  responsableNuevoNombre: string | null
  cambiadoPorNombre: string | null
  fechaHora: string
}

/**
 * Reasigna área/responsable de una operación y deja constancia en
 * `historial_operaciones_responsable` (issue #331/#333) — tabla existente
 * desde la #331 sin ninguna función que la usara todavía. Mismo patrón que
 * `actualizarEstadoIncidencia`/`alternarActivoPersona`: admin-only vía
 * `es_admin()` en código, sin función SQL nueva (la escritura corre por
 * `lib/db/`, que no está sujeta a RLS).
 */
export async function reasignarOperacion(
  operacionId: string,
  areaNueva: string,
  responsableNuevoId: string | null
): Promise<ResultadoOperaciones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    return await conTransaccion(async (client) => {
      const { rows: adminRows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!adminRows[0]?.es_admin) return { ok: false, error: 'Solo un administrador puede hacer esto.' }

      const { rows: actuales } = await client.query<{ area_responsable: string; responsable_id: string | null }>(
        'select area_responsable, responsable_id from operaciones where id = $1',
        [operacionId]
      )
      if (actuales.length === 0) return { ok: false, error: 'Operación no encontrada' }
      const anterior = actuales[0]

      await client.query('update operaciones set area_responsable = $1, responsable_id = $2 where id = $3', [
        areaNueva,
        responsableNuevoId,
        operacionId,
      ])

      await client.query(
        `insert into historial_operaciones_responsable
           (operacion_id, area_anterior, area_nueva, responsable_anterior_id, responsable_nuevo_id, cambiado_por)
         values ($1, $2, $3, $4, $5, $6)`,
        [operacionId, anterior.area_responsable, areaNueva, anterior.responsable_id, responsableNuevoId, usuarioId]
      )

      return { ok: true }
    }, usuarioId)
  } catch (error) {
    return { ok: false, error: 'No se ha podido reasignar: ' + (error as Error).message }
  }
}

export async function obtenerHistorialOperacion(operacionId: string): Promise<HistorialResponsableOperacion[]> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return []

  return conTransaccion(async (client) => {
    const { rows: adminRows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
    if (!adminRows[0]?.es_admin) return []

    const { rows } = await client.query(
      `select
         hor.id, hor.area_anterior, hor.area_nueva, hor.fecha_hora,
         antp.nombre as responsable_anterior_nombre,
         nuep.nombre as responsable_nuevo_nombre,
         camp.nombre as cambiado_por_nombre
       from historial_operaciones_responsable hor
       left join usuarios ant on ant.id = hor.responsable_anterior_id
       left join personas antp on antp.id = ant.persona_id
       left join usuarios nue on nue.id = hor.responsable_nuevo_id
       left join personas nuep on nuep.id = nue.persona_id
       left join usuarios cam on cam.id = hor.cambiado_por
       left join personas camp on camp.id = cam.persona_id
      where hor.operacion_id = $1
      order by hor.fecha_hora desc`,
      [operacionId]
    )

    return rows.map((fila: any) => ({
      id: fila.id,
      areaAnterior: fila.area_anterior,
      areaNueva: fila.area_nueva,
      responsableAnteriorNombre: fila.responsable_anterior_nombre,
      responsableNuevoNombre: fila.responsable_nuevo_nombre,
      cambiadoPorNombre: fila.cambiado_por_nombre,
      fechaHora: fila.fecha_hora,
    }))
  }, usuarioId)
}
