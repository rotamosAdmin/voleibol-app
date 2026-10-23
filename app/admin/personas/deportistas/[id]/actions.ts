'use server'

import { refresh } from 'next/cache'
import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { errorTemporadaCerrada } from '@/lib/db/comprobarTemporadaAbierta'
import { darDeAltaEnEquipo, type PosicionAsignada } from '@/lib/db/equipoDeportistas'
import { ErrorDeNegocio, ERROR_SESION_CADUCADA, errorDeAccion } from '@/lib/actions/erroresBD'

// Feature #638: asignar o cambiar el equipo de un deportista desde su ficha
// (Personas). Quitar el equipo y editar dorsal/posiciones reutilizan tal cual
// `darDeBajaDeportista`/`guardarDorsalYPosicionesDeportista` de la ficha del
// equipo. La ficha es de Personas pero el equipo es deportivo: hacen falta
// los dos permisos, mismo criterio que la importación CSV (feature #637).

export type ResultadoEquipoDeportista = { ok: true } | { ok: false; error: string }

const ERROR_SIN_PERMISO = 'No tienes permiso para gestionar el equipo de un deportista.'

async function tienePermisos(client: PoolClient): Promise<boolean> {
  return (await comprobarPermiso(client, 'gestionarPersonas')) && (await comprobarPermiso(client, 'gestionarDeportivo'))
}

/** Solo equipos de la temporada activa: es la única que se gestiona desde la ficha. */
async function errorEquipoNoDisponible(client: PoolClient, equipoId: string): Promise<string | null> {
  const { rows } = await client.query<{ activa: boolean }>(
    'select e.temporada_id = temporada_activa_id() as activa from equipos e where e.id = $1',
    [equipoId]
  )
  if (!rows[0]) return 'El equipo seleccionado no existe.'
  if (!rows[0].activa) return 'Solo se puede asignar un equipo de la temporada activa.'
  return errorTemporadaCerrada(client, equipoId)
}

function mensajeError(prefijo: string, error: unknown): string {
  return errorDeAccion(error, prefijo, { duplicado: 'No puede haber una posición repetida ni más de una posición principal.' }).error
}

export async function asignarEquipoDeportista(
  personaId: string,
  equipoId: string,
  dorsalCamiseta: number | null,
  posiciones: PosicionAsignada[]
): Promise<ResultadoEquipoDeportista> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }

  try {
    const permitido = await conTransaccion(async (client) => {
      if (!(await tienePermisos(client))) return false

      const { rows } = await client.query<{ fecha_baja: string | null }>(
        `select p.fecha_baja from personas p
           join persona_roles pr on pr.persona_id = p.id and pr.rol = 'deportista'
          where p.id = $1`,
        [personaId]
      )
      if (!rows[0]) throw new ErrorDeNegocio('El deportista no existe.')
      if (rows[0].fecha_baja) throw new ErrorDeNegocio('El deportista está de baja en el club.')

      const errorEquipo = await errorEquipoNoDisponible(client, equipoId)
      if (errorEquipo) throw new ErrorDeNegocio(errorEquipo)

      await darDeAltaEnEquipo(client, personaId, equipoId, dorsalCamiseta, posiciones)
      return true
    }, usuarioId)

    if (!permitido) return { ok: false, error: ERROR_SIN_PERMISO }
    refresh()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mensajeError('No se ha podido asignar el equipo', error) }
  }
}

/**
 * Cierra el alta actual (`fecha_baja` hoy, queda en el historial) y da de
 * alta en el nuevo equipo en la misma transacción: si el alta nueva falla,
 * el deportista conserva su equipo.
 */
export async function cambiarEquipoDeportista(
  equipoDeportistaId: string,
  nuevoEquipoId: string,
  dorsalCamiseta: number | null,
  posiciones: PosicionAsignada[]
): Promise<ResultadoEquipoDeportista> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }

  try {
    const permitido = await conTransaccion(async (client) => {
      if (!(await tienePermisos(client))) return false

      const { rows } = await client.query<{ persona_id: string; equipo_id: string }>(
        'select persona_id, equipo_id from equipo_deportistas where id = $1 and fecha_baja is null',
        [equipoDeportistaId]
      )
      const altaActual = rows[0]
      if (!altaActual) throw new ErrorDeNegocio('El deportista ya no está de alta en ese equipo.')
      if (altaActual.equipo_id === nuevoEquipoId) throw new ErrorDeNegocio('Elige un equipo distinto del actual.')

      const errorActual = await errorTemporadaCerrada(client, altaActual.equipo_id)
      if (errorActual) throw new ErrorDeNegocio(errorActual)
      const errorNuevo = await errorEquipoNoDisponible(client, nuevoEquipoId)
      if (errorNuevo) throw new ErrorDeNegocio(errorNuevo)

      await client.query('update equipo_deportistas set fecha_baja = current_date where id = $1', [equipoDeportistaId])
      await darDeAltaEnEquipo(client, altaActual.persona_id, nuevoEquipoId, dorsalCamiseta, posiciones)
      return true
    }, usuarioId)

    if (!permitido) return { ok: false, error: ERROR_SIN_PERMISO }
    refresh()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mensajeError('No se ha podido cambiar de equipo', error) }
  }
}
