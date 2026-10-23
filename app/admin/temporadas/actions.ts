'use server'

import { refresh } from 'next/cache'
import { accionConPermiso, opcionesAccion } from '@/lib/actions/accion'
import { errorTemporadaCerradaPorId } from '@/lib/db/comprobarTemporadaAbierta'
import { adaptadorObtieneActas } from '@/lib/competiciones/proveedores/construirAdaptador'
import { primerErrorTemporada } from '@/lib/temporadas/datosTemporada'
import {
  guardarOrganizadoresDeTemporada,
  obtenerCatalogoOrganizadores,
  obtenerPropuestaOrganizadores,
} from '@/lib/temporadas/organizadoresDeTemporada'
import type { OrganizadorCatalogo, OrganizadorSeleccionado } from '@/lib/temporadas/organizadoresTemporada'
import { ERROR_NO_ADMIN, type ResultadoTemporadas } from './temporadasComun'
import { ErrorDeNegocio } from '@/lib/actions/erroresBD'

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
  // Feature #749: lo mismo que valida el formulario, también en servidor.
  const errorValidacion = primerErrorTemporada({ nombre, fechaInicio, fechaFin })
  if (errorValidacion) return { ok: false, error: errorValidacion }

  const resultado = await accionConPermiso<ResultadoTemporadas>(
    'gestionarDeportivo',
    async (client) => {
      const { rows } = await client.query<{ id: string }>(
        'insert into temporadas (nombre, fecha_inicio, fecha_fin, activa) values ($1, $2, $3, false) returning id',
        [nombre.trim(), fechaInicio, fechaFin]
      )

      // Feature #750: los organizadores elegidos en el alta (propuestos desde la temporada más reciente).
      const errorOrganizadores = await guardarOrganizadoresDeTemporada(client, rows[0].id, organizadores)
      if (errorOrganizadores) throw new ErrorDeNegocio(errorOrganizadores)
      return { ok: true }
    },
    opcionesAccion('No se ha podido crear la temporada', {
      errorSinPermiso: ERROR_NO_ADMIN,
      duplicado: 'Ya existe una temporada con ese nombre. Elige uno distinto.',
    })
  )
  if (resultado.ok) refresh()
  return resultado
}

/**
 * Catálogo de organizadores y propuesta para el alta de una temporada
 * (feature #750): los de la temporada más reciente, editables antes de
 * guardar. Se pide al abrir `ModalNuevaTemporada`.
 */
export async function obtenerOrganizadoresParaNuevaTemporada(): Promise<
  { ok: true; catalogo: OrganizadorCatalogo[]; propuesta: OrganizadorSeleccionado[] } | { ok: false; error: string }
> {
  return accionConPermiso<{ ok: true; catalogo: OrganizadorCatalogo[]; propuesta: OrganizadorSeleccionado[] }>(
    'gestionarDeportivo',
    async (client) => ({
      ok: true,
      catalogo: await obtenerCatalogoOrganizadores(client),
      propuesta: await obtenerPropuestaOrganizadores(client),
    }),
    opcionesAccion('No se han podido cargar los organizadores', { errorSinPermiso: ERROR_NO_ADMIN })
  )
}

/**
 * Feature #860: «Ofrece acta» de un organizador. Es del organizador, no de la
 * temporada. Solo se activa si su adaptador sabe obtener actas.
 */
export async function actualizarOfreceActaOrganizador(proveedorId: string, ofreceActa: boolean): Promise<ResultadoTemporadas> {
  const resultado = await accionConPermiso<ResultadoTemporadas>(
    'gestionarDeportivo',
    async (client) => {
      const { rows } = await client.query<{ adaptador: string }>('select adaptador from proveedores_competicion where id = $1', [proveedorId])
      if (!rows[0]) return { ok: false, error: 'El organizador no existe.' }
      if (ofreceActa && !adaptadorObtieneActas(rows[0].adaptador)) return { ok: false, error: 'Este organizador no permite obtener actas.' }

      await client.query('update proveedores_competicion set ofrece_acta = $1 where id = $2', [ofreceActa, proveedorId])
      return { ok: true }
    },
    opcionesAccion('No se ha podido guardar', { errorSinPermiso: ERROR_NO_ADMIN })
  )
  if (resultado.ok) refresh()
  return resultado
}

export async function actualizarTemporada(
  id: string,
  nombre: string,
  fechaInicio: string,
  fechaFin: string,
  organizadores?: OrganizadorSeleccionado[]
): Promise<ResultadoTemporadas> {
  // Feature #749: lo mismo que valida el formulario, también en servidor.
  const errorValidacion = primerErrorTemporada({ nombre, fechaInicio, fechaFin })
  if (errorValidacion) return { ok: false, error: errorValidacion }

  const resultado = await accionConPermiso<ResultadoTemporadas>(
    'gestionarDeportivo',
    async (client) => {
      const errorTemporada = await errorTemporadaCerradaPorId(client, id)
      if (errorTemporada) throw new ErrorDeNegocio(errorTemporada)

      await client.query(
        'update temporadas set nombre = $1, fecha_inicio = $2, fecha_fin = $3 where id = $4',
        [nombre.trim(), fechaInicio, fechaFin, id]
      )

      // Feature #750: sin `organizadores`, se quedan como estaban.
      if (organizadores) {
        const errorOrganizadores = await guardarOrganizadoresDeTemporada(client, id, organizadores)
        if (errorOrganizadores) throw new ErrorDeNegocio(errorOrganizadores)
      }
      return { ok: true }
    },
    opcionesAccion('No se ha podido guardar', {
      errorSinPermiso: ERROR_NO_ADMIN,
      duplicado: 'Ya existe otra temporada con ese nombre. Elige uno distinto.',
    })
  )
  if (resultado.ok) refresh()
  return resultado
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
  const resultado = await accionConPermiso<ResultadoTemporadas>(
    'gestionarDeportivo',
    async (client) => {
      // Feature #749: una temporada cerrada no se puede activar (antes de
      // desactivar la actual, para no dejar el club sin temporada activa).
      const { rows } = await client.query<{ nombre: string; cerrada: boolean }>(
        'select nombre, cerrada from temporadas where id = $1',
        [id]
      )
      if (!rows[0]) return { ok: false, error: 'La temporada seleccionada no existe.' }
      if (rows[0].cerrada) return { ok: false, error: `La temporada "${rows[0].nombre}" está cerrada: no se puede activar.` }

      await client.query(
        `update temporadas set activa = false
          where activa = true and id <> $1
            and club_id = (select club_id from temporadas where id = $1)`,
        [id]
      )
      await client.query('update temporadas set activa = true where id = $1', [id])
      return { ok: true }
    },
    opcionesAccion('No se ha podido activar la temporada', { errorSinPermiso: ERROR_NO_ADMIN })
  )
  if (resultado.ok) refresh()
  return resultado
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
  const resultado = await accionConPermiso<ResultadoTemporadas>(
    'gestionarDeportivo',
    async (client, usuarioId) => {
      await client.query(
        'update temporadas set cerrada = true, cerrada_en = now(), cerrada_por = $1 where id = $2 and cerrada = false',
        [usuarioId, id]
      )
      return { ok: true }
    },
    opcionesAccion('No se ha podido cerrar la temporada', { errorSinPermiso: ERROR_NO_ADMIN })
  )
  if (resultado.ok) refresh()
  return resultado
}
