'use server'

import { refresh } from 'next/cache'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { errorTemporadaCerradaPorId } from '@/lib/db/comprobarTemporadaAbierta'
import { adaptadorObtieneActas } from '@/lib/competiciones/proveedores/construirAdaptador'
import { primerErrorTemporada } from '@/lib/temporadas/datosTemporada'
import {
  guardarOrganizadoresDeTemporada,
  obtenerCatalogoOrganizadores,
  obtenerPropuestaOrganizadores,
} from '@/lib/temporadas/organizadoresDeTemporada'
import type { OrganizadorCatalogo, OrganizadorSeleccionado } from '@/lib/temporadas/organizadoresTemporada'
import { ERROR_NO_ADMIN, ErrorValidacion, type ResultadoTemporadas } from './temporadasComun'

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
  fechaFin: string,
  organizadores: OrganizadorSeleccionado[] = []
): Promise<ResultadoTemporadas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  // Feature #749: lo mismo que valida el formulario, también en servidor.
  const errorValidacion = primerErrorTemporada({ nombre, fechaInicio, fechaFin })
  if (errorValidacion) return { ok: false, error: errorValidacion }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return false

      const { rows } = await client.query<{ id: string }>(
        'insert into temporadas (nombre, fecha_inicio, fecha_fin, activa) values ($1, $2, $3, false) returning id',
        [nombre.trim(), fechaInicio, fechaFin]
      )

      // Feature #750: los organizadores elegidos en el alta (propuestos desde la temporada más reciente).
      const errorOrganizadores = await guardarOrganizadoresDeTemporada(client, rows[0].id, organizadores)
      if (errorOrganizadores) throw new ErrorValidacion(errorOrganizadores)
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
          ? 'Ya existe una temporada con ese nombre. Elige uno distinto.'
          : error instanceof ErrorValidacion
            ? error.message
            : 'No se ha podido crear la temporada: ' + pgError.message,
    }
  }
}

/**
 * Catálogo de organizadores y propuesta para el alta de una temporada
 * (feature #750): los de la temporada más reciente, editables antes de
 * guardar. Se pide al abrir `ModalNuevaTemporada`.
 */
export async function obtenerOrganizadoresParaNuevaTemporada(): Promise<
  { ok: true; catalogo: OrganizadorCatalogo[]; propuesta: OrganizadorSeleccionado[] } | { ok: false; error: string }
> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const datos = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return null
      return { catalogo: await obtenerCatalogoOrganizadores(client), propuesta: await obtenerPropuestaOrganizadores(client) }
    }, usuarioId)

    if (!datos) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true, ...datos }
  } catch (error) {
    return { ok: false, error: 'No se han podido cargar los organizadores: ' + (error as Error).message }
  }
}

/**
 * Feature #860: «Ofrece acta» de un organizador. Es del organizador, no de la
 * temporada. Solo se activa si su adaptador sabe obtener actas.
 */
export async function actualizarOfreceActaOrganizador(proveedorId: string, ofreceActa: boolean): Promise<ResultadoTemporadas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const resultado = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return ERROR_NO_ADMIN

      const { rows } = await client.query<{ adaptador: string }>('select adaptador from proveedores_competicion where id = $1', [proveedorId])
      if (!rows[0]) return 'El organizador no existe.'
      if (ofreceActa && !adaptadorObtieneActas(rows[0].adaptador)) return 'Este organizador no permite obtener actas.'

      await client.query('update proveedores_competicion set ofrece_acta = $1 where id = $2', [ofreceActa, proveedorId])
      return null
    }, usuarioId)

    if (resultado) return { ok: false, error: resultado }
    refresh()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido guardar: ' + (error as Error).message }
  }
}

export async function actualizarTemporada(
  id: string,
  nombre: string,
  fechaInicio: string,
  fechaFin: string,
  organizadores?: OrganizadorSeleccionado[]
): Promise<ResultadoTemporadas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  // Feature #749: lo mismo que valida el formulario, también en servidor.
  const errorValidacion = primerErrorTemporada({ nombre, fechaInicio, fechaFin })
  if (errorValidacion) return { ok: false, error: errorValidacion }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return false

      const errorTemporada = await errorTemporadaCerradaPorId(client, id)
      if (errorTemporada) throw new Error(errorTemporada)

      await client.query(
        'update temporadas set nombre = $1, fecha_inicio = $2, fecha_fin = $3 where id = $4',
        [nombre.trim(), fechaInicio, fechaFin, id]
      )

      // Feature #750: sin `organizadores`, se quedan como estaban.
      if (organizadores) {
        const errorOrganizadores = await guardarOrganizadoresDeTemporada(client, id, organizadores)
        if (errorOrganizadores) throw new ErrorValidacion(errorOrganizadores)
      }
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
          ? 'Ya existe otra temporada con ese nombre. Elige uno distinto.'
          : error instanceof ErrorValidacion
            ? error.message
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
    const resultado = await conTransaccion(async (client): Promise<string | true> => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return ERROR_NO_ADMIN

      // Feature #749: una temporada cerrada no se puede activar (antes de
      // desactivar la actual, para no dejar el club sin temporada activa).
      const { rows } = await client.query<{ nombre: string; cerrada: boolean }>(
        'select nombre, cerrada from temporadas where id = $1',
        [id]
      )
      if (!rows[0]) return 'La temporada seleccionada no existe.'
      if (rows[0].cerrada) return `La temporada "${rows[0].nombre}" está cerrada: no se puede activar.`

      await client.query(
        `update temporadas set activa = false
          where activa = true and id <> $1
            and club_id = (select club_id from temporadas where id = $1)`,
        [id]
      )
      await client.query('update temporadas set activa = true where id = $1', [id])
      return true
    }, usuarioId)

    if (resultado !== true) return { ok: false, error: resultado }
    refresh()
    return { ok: true }
  } catch (error) {
    const pgError = error as { message?: string }
    return { ok: false, error: 'No se ha podido activar la temporada: ' + pgError.message }
  }
}

/**
 * Cierre de temporada (issue #361, "histórico inmutable") — irreversible
 * desde la UI (a diferencia de `activarTemporada`, aquí no hay acción de
 * "reabrir"): a partir de aquí, `errorTemporadaCerrada`/`errorTemporadaCerradaPorId`
 * (`lib/db/comprobarTemporadaAbierta.ts`) bloquean cualquier alta/edición
 * sobre los equipos de esta temporada — y todo lo que cuelga de ellos
 * (horarios, partidos, competiciones) — desde cada punto de escritura que
 * los usa, no mediante RLS (mismo criterio que el resto de `lib/db/`).
 */
export async function cerrarTemporada(id: string): Promise<ResultadoTemporadas> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return false

      await client.query(
        'update temporadas set cerrada = true, cerrada_en = now(), cerrada_por = $1 where id = $2 and cerrada = false',
        [usuarioId, id]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    refresh()
    return { ok: true }
  } catch (error) {
    const pgError = error as { message?: string }
    return { ok: false, error: 'No se ha podido cerrar la temporada: ' + pgError.message }
  }
}
