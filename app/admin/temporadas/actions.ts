'use server'

import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'

export type ResultadoTemporadas = { ok: true } | { ok: false; error: string }

const ERROR_NO_ADMIN = 'Solo un administrador puede hacer esto.'

/**
 * `temporadas.activa` tiene `DEFAULT true` (issue #248 — pensado solo para la
 * fila sembrada en la propia migración), así que toda alta nueva debe fijar
 * `activa = false` explícitamente: si no, violaría el índice único parcial
 * `temporadas_una_activa_por_club` en cuanto ya exista una temporada activa
 * (que siempre existe, issue #249).
 */
export async function crearTemporada(
  nombre: string,
  fechaInicio: string,
  fechaFin: string
): Promise<ResultadoTemporadas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      await client.query(
        'insert into temporadas (nombre, fecha_inicio, fecha_fin, activa) values ($1, $2, $3, false)',
        [nombre.trim(), fechaInicio, fechaFin]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    const pgError = error as { code?: string; message?: string }
    return {
      ok: false,
      error:
        pgError.code === '23505'
          ? 'Ya existe una temporada con ese nombre. Elige uno distinto.'
          : 'No se ha podido crear la temporada: ' + pgError.message,
    }
  }
}

export async function actualizarTemporada(
  id: string,
  nombre: string,
  fechaInicio: string,
  fechaFin: string
): Promise<ResultadoTemporadas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      await client.query(
        'update temporadas set nombre = $1, fecha_inicio = $2, fecha_fin = $3 where id = $4',
        [nombre.trim(), fechaInicio, fechaFin, id]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    const pgError = error as { code?: string; message?: string }
    return {
      ok: false,
      error:
        pgError.code === '23505'
          ? 'Ya existe otra temporada con ese nombre. Elige uno distinto.'
          : 'No se ha podido guardar: ' + pgError.message,
    }
  }
}

/**
 * Desactiva la temporada activa del club antes de activar la indicada — en
 * ese orden, dentro de la misma transacción — para no violar nunca el
 * índice único parcial `temporadas_una_activa_por_club` (issue #248). A
 * partir de aquí, `temporada_activa_id()` (issue #249) devuelve esta
 * temporada, así que los equipos que se creen desde ahora caen aquí por
 * defecto; los ya existentes no se tocan.
 */
export async function activarTemporada(id: string): Promise<ResultadoTemporadas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      await client.query(
        `update temporadas set activa = false
          where activa = true and id <> $1
            and club_id = (select club_id from temporadas where id = $1)`,
        [id]
      )
      await client.query('update temporadas set activa = true where id = $1', [id])
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    const pgError = error as { message?: string }
    return { ok: false, error: 'No se ha podido activar la temporada: ' + pgError.message }
  }
}
