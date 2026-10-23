'use server'

import { refresh } from 'next/cache'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { errorTemporadaCerrada, errorTemporadaCerradaPorId } from '@/lib/db/comprobarTemporadaAbierta'
import { CompetitionService } from '@/lib/competiciones/CompetitionService'
import { construirAdaptador } from '@/lib/competiciones/proveedores/construirAdaptador'
import { sincronizarCompeticionesDeTemporada } from '@/lib/competiciones/sincronizarCompeticionesActivas'
import { contextoDeCompeticion } from '@/lib/competiciones/contextoOrganizador'
import { obtenerFilasClasificacion, type FilaClasificacion } from '@/lib/competiciones/obtenerClasificaciones'
import { conEnlace, ERROR_NO_ADMIN, type ResultadoCompeticiones } from './competicionesResultado'
import { ErrorDeNegocio, ERROR_SESION_CADUCADA, errorDeAccion } from '@/lib/actions/erroresBD'

/**
 * Sincroniza una competición ya enlazada (issue #359) — resuelve el
 * `adaptador` de su proveedor y delega en
 * `CompetitionService.sincronizarCompeticion()` (upsert de partidos,
 * snapshot de clasificación e historial, lib/competiciones/CompetitionService.ts).
 * Oculto en la interfaz para competiciones de proveedor manual (sin
 * sincronización real), pero igualmente comprobado aquí por si acaso.
 */
export async function sincronizarCompeticionAction(competicionId: string): Promise<ResultadoCompeticiones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }

  try {
    const previo = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return { esAdmin: false as const, adaptador: null, contexto: null }

      const { rows } = await client.query<{ adaptador: string; equipo_id: string }>(
        `select pc.adaptador, c.equipo_id
           from competiciones c
           join proveedores_competicion pc on pc.id = c.proveedor_id
          where c.id = $1`,
        [competicionId]
      )
      if (!rows[0]) return { esAdmin: true as const, adaptador: null, contexto: null }

      const errorTemporada = await errorTemporadaCerrada(client, rows[0].equipo_id)
      if (errorTemporada) throw new ErrorDeNegocio(errorTemporada)

      return { esAdmin: true as const, adaptador: rows[0].adaptador, contexto: await contextoDeCompeticion(client, competicionId) }
    }, usuarioId)

    if (!previo.esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    if (!previo.adaptador) return { ok: false, error: 'La competición no existe.' }

    const servicio = new CompetitionService(construirAdaptador(previo.adaptador, previo.contexto ?? undefined))
    const resultado = conEnlace(await servicio.sincronizarCompeticion(competicionId), previo.adaptador, previo.contexto)
    refresh() // el historial de sincronizaciones se escribe también si falla
    return resultado
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido sincronizar')
  }
}

/** Espera mínima entre dos sincronizaciones de una misma competición lanzadas desde "Hoy en el club" (issue #620) o la pantalla de Partidos (feature #632). */
const MINUTOS_ESPERA_ACTUALIZAR_RESULTADO = 5

type FilaPartidoActualizable = {
  estado: string
  origen: string
  resultado_manual: boolean
  empezado: boolean
  competicion_id: string | null
  equipo_id: string | null
  adaptador: string | null
  proveedor_activo: boolean | null
  sincronizada_hace_poco: boolean
}

/**
 * Icono "Actualizar resultado" de cada partido en "Hoy en el club" (issue
 * #620) — resincroniza con la federación la competición de UN partido, la
 * misma sincronización que `sincronizarCompeticionAction`. Recibe el id del
 * partido, nunca el de la competición, y vuelve a comprobar aquí todo lo
 * que decide si se muestra el icono (partido ya empezado, ni finalizado ni
 * cancelado, sincronizado y de proveedor activo no manual)
 * para que no sirva como atajo para sincronizar cualquier cosa. Contra
 * abusos (decisión del usuario): nada de actualización masiva, y se rechaza
 * si la competición ya se sincronizó — por cualquier vía, con éxito o con
 * error, según `historial_sincronizaciones_competicion` — hace menos de
 * `MINUTOS_ESPERA_ACTUALIZAR_RESULTADO` minutos.
 *
 * Feature #632: la pantalla de Partidos la usa también para partidos de días
 * anteriores que siguen sin resultado (p. ej. jugados el fin de semana y aún
 * "Confirmado"), así que ya no exige que el partido sea de hoy — basta con
 * que haya empezado. La temporada cerrada y la espera mínima siguen
 * acotando su uso.
 *
 * Feature #799: también en un partido finalizado con resultado manual, para
 * traer el oficial en cuanto la federación lo publique.
 */
export async function actualizarResultadoPartidoAction(partidoId: string): Promise<ResultadoCompeticiones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }

  try {
    const previo = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return { esAdmin: false as const }

      const { rows } = await client.query<FilaPartidoActualizable>(
        `select
           p.estado, p.origen, p.resultado_manual,
           e.fecha_hora <= now() as empezado,
           c.id as competicion_id, c.equipo_id,
           pc.adaptador, pc.activo as proveedor_activo,
           exists (
             select 1 from historial_sincronizaciones_competicion h
              where h.competicion_id = c.id
                and h.creado_en > now() - make_interval(mins => $2)
           ) as sincronizada_hace_poco
         from partidos p
         join eventos e on e.id = p.evento_id
         left join competiciones c on c.id = p.competicion_id
         left join proveedores_competicion pc on pc.id = c.proveedor_id
        where p.id = $1`,
        [partidoId, MINUTOS_ESPERA_ACTUALIZAR_RESULTADO]
      )
      const partido = rows[0]
      if (!partido) throw new ErrorDeNegocio('El partido no existe.')

      if (
        partido.origen !== 'sincronizado' ||
        !partido.competicion_id ||
        !partido.proveedor_activo ||
        partido.adaptador === 'manual'
      ) {
        throw new ErrorDeNegocio('El resultado de este partido no se sincroniza con ninguna federación.')
      }
      // Feature #799: con un resultado manual sigue pudiendo pedirse el oficial.
      if ((partido.estado === 'finalizado' && !partido.resultado_manual) || partido.estado === 'cancelado') {
        throw new ErrorDeNegocio('Este partido ya está finalizado o cancelado.')
      }
      if (!partido.empezado) {
        throw new ErrorDeNegocio('Solo se puede actualizar el resultado de un partido que ya ha empezado.')
      }
      if (partido.sincronizada_hace_poco) {
        throw new ErrorDeNegocio(
          `El resultado se ha actualizado hace menos de ${MINUTOS_ESPERA_ACTUALIZAR_RESULTADO} minutos. Inténtalo de nuevo más tarde.`
        )
      }

      const errorTemporada = await errorTemporadaCerrada(client, partido.equipo_id!)
      if (errorTemporada) throw new ErrorDeNegocio(errorTemporada)

      return {
        esAdmin: true as const,
        competicionId: partido.competicion_id,
        adaptador: partido.adaptador!,
        contexto: await contextoDeCompeticion(client, partido.competicion_id),
      }
    }, usuarioId)

    if (!previo.esAdmin) return { ok: false, error: ERROR_NO_ADMIN }

    const servicio = new CompetitionService(construirAdaptador(previo.adaptador, previo.contexto ?? undefined))
    const resultado = conEnlace(await servicio.sincronizarCompeticion(previo.competicionId), previo.adaptador, previo.contexto)
    refresh() // el historial de sincronizaciones se escribe también si falla
    return resultado
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido sincronizar')
  }
}

export type ResultadoSincronizacionTemporada = { ok: true; sincronizadas: number; errores: number } | { ok: false; error: string }

/**
 * Botón "Actualizar todo" del listado de competiciones (issue #494, épica
 * #486) — sincroniza de una vez todas las competiciones de proveedor no
 * manual de esta temporada, en vez de una a una con
 * `sincronizarCompeticionAction`. Comprueba `es_admin()`/temporada abierta
 * una sola vez aquí y delega el resto en
 * `sincronizarCompeticionesDeTemporada()` (misma lógica de sincronización
 * por competición ya construida para el cron de la issue #491, sin volver a
 * comprobar sesión por cada una). Un fallo al sincronizar una competición no
 * impide sincronizar el resto, igual que ese cron.
 */
export async function sincronizarTemporadaAction(temporadaId: string): Promise<ResultadoSincronizacionTemporada> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return false

      const errorTemporada = await errorTemporadaCerradaPorId(client, temporadaId)
      if (errorTemporada) throw new ErrorDeNegocio(errorTemporada)

      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }

    const resultados = await sincronizarCompeticionesDeTemporada(temporadaId)
    const errores = resultados.filter((r) => !r.resultado.ok).length
    refresh()
    return { ok: true, sincronizadas: resultados.length, errores }
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido sincronizar la temporada')
  }
}

export type ResultadoClasificacionCompeticion = { ok: true; filas: FilaClasificacion[] } | { ok: false; error: string }

/**
 * Clasificación de una competición para su detalle (`ModalCompeticion`,
 * feature #754): se pide al abrirlo — o al cambiar de equipo dentro de él —
 * en vez de cargar con la página la de todas las competiciones de la
 * temporada. Solo lectura: se permite también en una temporada cerrada.
 */
export async function obtenerClasificacionCompeticionAction(competicionId: string): Promise<ResultadoClasificacionCompeticion> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }

  try {
    const filas = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return null
      return obtenerFilasClasificacion(client, competicionId)
    }, usuarioId)

    if (!filas) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true, filas }
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido cargar la clasificación')
  }
}
