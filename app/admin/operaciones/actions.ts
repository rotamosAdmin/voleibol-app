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
 * Marca abierta/resuelta una operación de tipo 'incidencia' — trasladada
 * desde `app/admin/incidencias/actions.ts` (issue #333: la pantalla
 * dedicada desaparece, toda su gestión vive ya en la bandeja). Escribe
 * sobre `incidencias.estado`, no sobre `operaciones.estado`: esa tabla
 * sigue siendo la fuente de escritura real (docs/DATABASE.md) —
 * `registrar_resolucion_incidencia()` propaga el cambio a "operaciones" por
 * trigger. `id` es el id de la operación, pero también el de la incidencia
 * (mismo valor: `crear_operacion_para_incidencia()` los iguala al crear la
 * fila). Tarea/alerta/solicitud (issues #334-336) no tienen todavía una
 * tabla propia ni una forma de resolverse — este botón solo se ofrece para
 * `tipo === 'incidencia'` en `ModalOperacion`.
 */
export async function actualizarEstadoIncidencia(id: string, nuevoEstado: string): Promise<ResultadoOperaciones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      await client.query('update incidencias set estado = $1 where id = $2', [nuevoEstado, id])
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: 'Solo un administrador puede hacer esto.' }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido actualizar: ' + (error as Error).message }
  }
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

/**
 * Crea una operación de tipo 'tarea' (issue #334, Fase 4 del análisis
 * #239) — primer tipo además de incidencia que escribe en "operaciones"
 * directamente (incidencia sigue insertando en `incidencias`, propagada
 * por `crear_operacion_para_incidencia()`). Admin-only vía `es_admin()` en
 * código, mismo criterio que el resto de escrituras de este fichero;
 * `creador_id` queda fijado al admin que la crea, sin campo propio en el
 * formulario (el "quién la crea" del issue es implícito, no seleccionable).
 */
export async function crearTarea(datos: {
  descripcion: string
  areaResponsable: string
  prioridad: string | null
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  if (!datos.descripcion.trim()) return { ok: false, error: 'Describe la tarea.' }

  try {
    return await conTransaccion(async (client) => {
      const { rows: adminRows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!adminRows[0]?.es_admin) return { ok: false, error: 'Solo un administrador puede hacer esto.' }

      const { rows } = await client.query<{ id: string }>(
        `insert into operaciones (tipo, area_responsable, prioridad, descripcion, creador_id)
         values ('tarea', $1, $2, $3, $4)
         returning id`,
        [datos.areaResponsable, datos.prioridad, datos.descripcion.trim(), usuarioId]
      )
      return { ok: true, id: rows[0].id }
    }, usuarioId)
  } catch (error) {
    return { ok: false, error: 'No se ha podido crear la tarea: ' + (error as Error).message }
  }
}

/**
 * Marca abierta/resuelta una operación que NO es de tipo 'incidencia'
 * (issue #334: tarea es el primer tipo que resuelve directamente sobre
 * "operaciones", a diferencia de `actualizarEstadoIncidencia()`, que
 * escribe en `incidencias` y deja que `registrar_resolucion_incidencia()`
 * propague el cambio). Replica en código la misma lógica de esa función
 * para `resuelta_en`/`resuelta_por`, ya que aquí no hay trigger que la
 * aplique. Alerta/solicitud (issues #335-336) podrán reutilizarla tal cual.
 */
export async function actualizarEstadoOperacion(id: string, nuevoEstado: string): Promise<ResultadoOperaciones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      await client.query(
        `update operaciones
            set estado = $1,
                resuelta_en = case when $1 = 'resuelta' then now() else null end,
                resuelta_por = case when $1 = 'resuelta' then $2::uuid else null end
          where id = $3`,
        [nuevoEstado, usuarioId, id]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: 'Solo un administrador puede hacer esto.' }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido actualizar: ' + (error as Error).message }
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
