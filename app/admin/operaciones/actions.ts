'use server'

import { refresh } from 'next/cache'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { crearClienteSupabaseAdmin } from '@/lib/supabaseAdmin'
import { BUCKET_FOTOS_INCIDENCIAS, firmarUrlFotoIncidencia } from '@/lib/fotoIncidencia'
import { esCodigoAlerta, type ConfiguracionAlerta } from '@/lib/operaciones/configuracionAlertas'
import { comprobarOperacionesVisibles } from '@/lib/operaciones/visibilidad'
import { condicionSolicitudRestablecimiento } from '@/lib/operaciones/solicitudRestablecimiento'
import { generarContrasenaTemporalPersona, type ResultadoContrasenaTemporal } from '@/app/admin/personas/cuentaPersonaActions'

export type ResultadoOperaciones = { ok: true } | { ok: false; error: string }

// Feature #603: resolver, reabrir, reasignar, crear tareas y consultar el
// detalle piden `accederOperaciones` y que la operación sea visible para
// quien llama (`comprobarOperacionesVisibles`: el director técnico solo
// toca las suyas). Eliminar y configurar alertas siguen siendo solo del
// admin (`gestionarClub`).
const ERROR_SIN_PERMISO = 'No tienes permiso para hacer esto.'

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
      if (!(await comprobarOperacionesVisibles(client, [id]))) return false

      await client.query('update incidencias set estado = $1 where id = $2', [nuevoEstado, id])
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_SIN_PERMISO }
    refresh()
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
 * `es_admin()` en código, sin función SQL nueva (`operaciones` aún no tiene
 * RLS real, feature #583 — la barrera es esta comprobación).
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
      if (!(await comprobarOperacionesVisibles(client, [operacionId]))) return { ok: false, error: ERROR_SIN_PERMISO }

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

      refresh()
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
      if (!(await comprobarPermiso(client, 'accederOperaciones'))) return { ok: false, error: ERROR_SIN_PERMISO }

      const { rows } = await client.query<{ id: string }>(
        `insert into operaciones (tipo, area_responsable, prioridad, descripcion, creador_id)
         values ('tarea', $1, $2, $3, $4)
         returning id`,
        [datos.areaResponsable, datos.prioridad, datos.descripcion.trim(), usuarioId]
      )
      refresh()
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
      if (!(await comprobarOperacionesVisibles(client, [id]))) return false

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

    if (!esAdmin) return { ok: false, error: ERROR_SIN_PERMISO }
    refresh()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido actualizar: ' + (error as Error).message }
  }
}

/**
 * Marca resueltas varias operaciones de golpe (issue #567) — misma
 * escritura que `actualizarEstadoIncidencia`/`actualizarEstadoOperacion`,
 * pero en una única transacción (o todas o ninguna). Solo toca las que
 * siguen abiertas: una ya resuelta conserva su `resuelta_en`/`resuelta_por`
 * originales. Incidencia sigue escribiendo en `incidencias.estado`
 * (`registrar_resolucion_incidencia()` propaga a "operaciones"); el resto
 * de tipos, directamente sobre "operaciones".
 */
export async function resolverOperacionesEnMasa(ids: string[]): Promise<ResultadoOperaciones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }
  if (ids.length === 0) return { ok: true }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarOperacionesVisibles(client, ids))) return false

      await client.query(`update incidencias set estado = 'resuelta' where id = any($1::uuid[]) and estado = 'abierta'`, [ids])
      await client.query(
        `update operaciones
            set estado = 'resuelta', resuelta_en = now(), resuelta_por = $2::uuid
          where id = any($1::uuid[]) and tipo <> 'incidencia' and estado = 'abierta'`,
        [ids, usuarioId]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_SIN_PERMISO }
    refresh()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se han podido resolver: ' + (error as Error).message }
  }
}

/**
 * Elimina varias operaciones de golpe (issue #567) en una única
 * transacción. Incidencia se borra desde `incidencias` (fuente de escritura
 * real, docs/DATABASE.md) — `borrar_operacion_de_incidencia()` se lleva su
 * fila de "operaciones"; el resto de tipos, directamente de "operaciones".
 * `historial_operaciones_responsable` cae por el FK ON DELETE CASCADE.
 *
 * Las fotos de las incidencias borradas se eliminan después del bucket
 * `incidencias` (decisión de la issue: no dejar archivos huérfanos), fuera
 * de la transacción y sin deshacer nada si Storage falla — la operación ya
 * no existe y un archivo suelto no rompe nada.
 */
export async function eliminarOperacionesEnMasa(ids: string[]): Promise<ResultadoOperaciones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }
  if (ids.length === 0) return { ok: true }

  let rutas: string[]
  try {
    const resultado = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarClub'))) return null

      const { rows } = await client.query<{ foto_ruta: string | null }>(
        'delete from incidencias where id = any($1::uuid[]) returning foto_ruta',
        [ids]
      )
      await client.query('delete from operaciones where id = any($1::uuid[])', [ids])
      return rows.map((fila) => fila.foto_ruta).filter((ruta): ruta is string => !!ruta)
    }, usuarioId)

    if (resultado === null) return { ok: false, error: 'Solo un administrador puede hacer esto.' }
    rutas = resultado
  } catch (error) {
    return { ok: false, error: 'No se han podido eliminar: ' + (error as Error).message }
  }

  if (rutas.length > 0) {
    try {
      await crearClienteSupabaseAdmin().storage.from(BUCKET_FOTOS_INCIDENCIAS).remove(rutas)
    } catch {
      // Ver comentario de la función: un archivo huérfano no justifica
      // devolver error de una eliminación que ya se ha confirmado.
    }
  }

  refresh()
  return { ok: true }
}

/**
 * Guarda qué alertas automáticas están activas (feature #570, modal
 * "Configurar alertas" de la pestaña Alerta). Upsert por `codigo` — una
 * alerta sin fila cuenta como activa (`alertaActiva()`), así que crear la
 * fila aquí si faltara no cambia nada salvo lo que el admin haya marcado.
 * Solo afecta a la generación futura: no toca las filas ya creadas en
 * "operaciones". Mismo patrón admin-only que el resto de la bandeja.
 */
export async function guardarConfiguracionAlertas(configuracion: ConfiguracionAlerta[]): Promise<ResultadoOperaciones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }
  if (configuracion.some((c) => !esCodigoAlerta(c.codigo))) return { ok: false, error: 'Alerta desconocida' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarClub'))) return false

      for (const { codigo, activa } of configuracion) {
        await client.query(
          `insert into configuracion_alertas (codigo, activa, actualizado_por)
           values ($1, $2, $3)
           on conflict (club_id, codigo) do update
             set activa = excluded.activa, actualizado_por = excluded.actualizado_por, actualizado_en = now()`,
          [codigo, activa, usuarioId]
        )
      }
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: 'Solo un administrador puede hacer esto.' }
    refresh()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido guardar: ' + (error as Error).message }
  }
}

/**
 * URL firmada de corta duración de la foto de una incidencia (techdebt
 * #590): el bucket es privado, así que el modal de Operaciones la pide al
 * abrirse en vez de recibir una URL pública con la fila. Admin-only, igual
 * que el resto de la bandeja. null si no hay foto o Storage falla.
 */
export async function obtenerUrlFotoIncidencia(incidenciaId: string): Promise<string | null> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return null

  const ruta = await conTransaccion(async (client) => {
    if (!(await comprobarOperacionesVisibles(client, [incidenciaId]))) return null
    const { rows } = await client.query<{ foto_ruta: string | null }>(
      'select foto_ruta from incidencias where id = $1',
      [incidenciaId]
    )
    return rows[0]?.foto_ruta ?? null
  }, usuarioId)

  return ruta ? firmarUrlFotoIncidencia(ruta) : null
}

export async function obtenerHistorialOperacion(operacionId: string): Promise<HistorialResponsableOperacion[]> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return []

  return conTransaccion(async (client) => {
    if (!(await comprobarOperacionesVisibles(client, [operacionId]))) return []

    const { rows } = await client.query<{
      id: string
      area_anterior: string | null
      area_nueva: string | null
      fecha_hora: string
      responsable_anterior_nombre: string | null
      responsable_nuevo_nombre: string | null
      cambiado_por_nombre: string | null
    }>(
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

    return rows.map((fila) => ({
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

/**
 * "Generar contraseña temporal" desde una solicitud de restablecimiento
 * (feature #646): la de una cuenta sin ningún email al que enviar el enlace.
 * Reutiliza `generarContrasenaTemporalPersona()` de Personas tal cual — con
 * su comprobación de `gestionarPersonas` sobre la persona —, que además deja
 * resuelta la solicitud.
 */
export async function generarContrasenaTemporalDesdeSolicitud(operacionId: string): Promise<ResultadoContrasenaTemporal> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const personaId = await conTransaccion(async (client) => {
      if (!(await comprobarOperacionesVisibles(client, [operacionId]))) return null
      const { rows } = await client.query<{ persona_id: string }>(
        `select o.persona_id from operaciones o
          where o.id = $1 and o.estado = 'abierta' and ${condicionSolicitudRestablecimiento('o')}`,
        [operacionId]
      )
      return rows[0]?.persona_id ?? null
    }, usuarioId)
    if (!personaId) return { ok: false, error: 'Esta operación no es una solicitud de restablecimiento abierta.' }

    return generarContrasenaTemporalPersona(personaId)
  } catch (error) {
    return { ok: false, error: 'No se ha podido generar la contraseña: ' + (error as Error).message }
  }
}
