'use server'

import { refresh } from 'next/cache'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { ErrorDeNegocio } from '@/lib/actions/erroresBD'
import { mensajeErrorBorrado } from '@/lib/erroresSupabase'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { errorTemporadaCerrada, errorTemporadaCerradaPorId } from '@/lib/db/comprobarTemporadaAbierta'

export type ResultadoEquipos = { ok: true } | { ok: false; error: string }

const ERROR_NO_ADMIN = 'Solo un administrador puede hacer esto.'

export async function crearEquipo(
  nombre: string,
  tipoLiga: string,
  categoria: string,
  genero: string,
  temporadaId: string
): Promise<ResultadoEquipos> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return false

      // Issue #362: el alta ahora vive dentro de la ficha de una temporada
      // concreta — temporadaId explícito, ya no el DEFAULT de la columna
      // (temporada_activa_id(), issue #249), que insertaría en la temporada
      // equivocada si se administra una temporada que no es la activa.
      const errorTemporada = await errorTemporadaCerradaPorId(client, temporadaId)
      if (errorTemporada) throw new Error(errorTemporada)

      await client.query(
        'insert into equipos (nombre, tipo_liga, categoria, genero, club_id, temporada_id) values ($1, $2, $3, $4, club_unico_id(), $5)',
        [nombre.trim(), tipoLiga, categoria, genero, temporadaId]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    refresh()
    return { ok: true }
  } catch (error) {
    const pgError = error as { code?: string; message?: string }
    return {
      ok: false,
      error:
        pgError.code === '23505'
          ? 'Ya existe un equipo con ese nombre. Elige uno distinto.'
          : 'No se ha podido crear el equipo: ' + pgError.message,
    }
  }
}

export async function actualizarEquipo(
  id: string,
  nombre: string,
  tipoLiga: string,
  categoria: string,
  genero: string
): Promise<ResultadoEquipos> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return false

      const errorTemporada = await errorTemporadaCerrada(client, id)
      if (errorTemporada) throw new Error(errorTemporada)

      await client.query(
        'update equipos set nombre = $1, tipo_liga = $2, categoria = $3, genero = $4 where id = $5',
        [nombre.trim(), tipoLiga, categoria, genero, id]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    refresh()
    return { ok: true }
  } catch (error) {
    const pgError = error as { code?: string; message?: string }
    return {
      ok: false,
      error:
        pgError.code === '23505'
          ? 'Ya existe otro equipo con ese nombre. Elige uno distinto.'
          : 'No se ha podido guardar: ' + pgError.message,
    }
  }
}

export async function borrarEquipo(id: string, nombre: string): Promise<ResultadoEquipos> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return false

      const errorTemporada = await errorTemporadaCerrada(client, id)
      if (errorTemporada) throw new ErrorDeNegocio(errorTemporada)

      await client.query('delete from equipos where id = $1', [id])
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    refresh()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mensajeErrorBorrado(error as { code?: string; message: string }, nombre) }
  }
}
