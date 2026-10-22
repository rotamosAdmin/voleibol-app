'use server'

import { refresh } from 'next/cache'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { mensajeErrorBorrado } from '@/lib/erroresSupabase'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { validarBalonesAGuardar, type BalonesAGuardar } from '@/lib/pabellones/tiposBalon'
import { construirResumenAfectados, type FilaAfectado } from '@/lib/pabellones/resumenAfectados'
import { zonaClubDe } from '@/lib/club'
import { ERROR_NO_ADMIN, type ResultadoPabellones, guardarBalones } from './pabellonesComun'

/**
 * Solo el inventario de balones de una cancha (feature #604): lo que el
 * responsable de material puede editar en Pabellones (`gestionarBalones`).
 * Nombre, cierres y borrado siguen con `gestionarClub` (`actualizarCancha`).
 */
export async function actualizarBalonesCancha(id: string, balones: BalonesAGuardar): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }
  const balonesValidos = validarBalonesAGuardar(balones)
  if (!balonesValidos.ok) return balonesValidos

  try {
    const puedeEditar = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarBalones'))) return false

      await guardarBalones(client, id, balonesValidos.valor)
      return true
    }, usuarioId)

    if (!puedeEditar) return { ok: false, error: 'No tienes permiso para editar los balones.' }
    refresh()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'Error al guardar: ' + (error as Error).message }
  }
}

export async function actualizarCancha(
  id: string,
  nombre: string,
  balones: BalonesAGuardar
): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }
  const balonesValidos = validarBalonesAGuardar(balones)
  if (!balonesValidos.ok) return balonesValidos

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarClub'))) return false

      await client.query('update canchas set nombre = $1 where id = $2', [nombre.trim(), id])
      await guardarBalones(client, id, balonesValidos.valor)
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    refresh()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'Error al guardar: ' + (error as Error).message }
  }
}

export async function borrarCancha(id: string, nombre: string): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarClub'))) return false

      await client.query('delete from canchas where id = $1', [id])
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    refresh()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mensajeErrorBorrado(error as { code?: string; message: string }, nombre) }
  }
}

export async function crearCancha(
  pabellonId: string,
  nombre: string,
  balones: BalonesAGuardar
): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }
  const balonesValidos = validarBalonesAGuardar(balones)
  if (!balonesValidos.ok) return balonesValidos

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarClub'))) return false

      const { rows } = await client.query<{ id: string }>(
        'insert into canchas (pabellon_id, nombre) values ($1, $2) returning id',
        [pabellonId, nombre.trim()]
      )
      await guardarBalones(client, rows[0].id, balonesValidos.valor)
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    refresh()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido añadir: ' + (error as Error).message }
  }
}

export async function cerrarCancha(id: string, motivo: string, fechaFin: string | null): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarClub'))) return false

      const { rows: canchaRows } = await client.query<{ pabellon_id: string }>(
        'select pabellon_id from canchas where id = $1',
        [id]
      )
      const pabellonId = canchaRows[0]?.pabellon_id
      if (!pabellonId) throw new Error('Cancha no encontrada')

      const { rows: afectados } = await client.query<FilaAfectado>(
        `select equipo_id, equipo_nombre, cancha_id, cancha_nombre, origen, dia_semana, hora_inicio, sesion_id, fecha_hora
         from equipos_sesiones_afectados_por_cierre(null, $1)`,
        [id]
      )

      await client.query(
        'update canchas set disponible = false, cierre_fecha_fin = $1, cerrado_en = now(), cerrado_por = $2 where id = $3',
        [fechaFin, usuarioId, id]
      )

      // La incidencia general exige pabellon_id (incidencia_tiene_ubicacion):
      // cancha_id sola no basta, igual que ya exige el selector del
      // formulario de incidencia general (docs/ARCHITECTURE.md, IncidentForm).
      await client.query(
        `insert into incidencias (tipo, descripcion, pabellon_id, cancha_id, reportado_por)
         values ('cierre_recurso', $1, $2, $3, $4)`,
        [`${motivo}\n\n${construirResumenAfectados(afectados, await zonaClubDe(client))}`, pabellonId, id, usuarioId]
      )

      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    refresh()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido cerrar la cancha: ' + (error as Error).message }
  }
}

export async function reabrirCancha(id: string): Promise<ResultadoPabellones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarClub'))) return false

      await client.query(
        'update canchas set disponible = true, cierre_fecha_fin = null, cerrado_en = null, cerrado_por = null where id = $1',
        [id]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    refresh()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido reabrir: ' + (error as Error).message }
  }
}
