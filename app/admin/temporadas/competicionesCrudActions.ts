'use server'

import { refresh } from 'next/cache'
import { randomUUID } from 'node:crypto'
import { accionConPermiso, opcionesAccion } from '@/lib/actions/accion'
import { errorTemporadaCerrada } from '@/lib/db/comprobarTemporadaAbierta'
import { CompetitionService } from '@/lib/competiciones/CompetitionService'
import { construirAdaptador } from '@/lib/competiciones/proveedores/construirAdaptador'
import { contextoDeCompeticion } from '@/lib/competiciones/contextoOrganizador'
import { errorReglasCompeticion, type ReglasCompeticion } from '@/lib/competiciones/reglasCompeticion'
import type { PoolClient } from 'pg'
import { ERROR_NO_ADMIN, type ResultadoCompeticiones } from './competicionesResultado'
import { ErrorDeNegocio, errorDeAccion } from '@/lib/actions/erroresBD'
import { esIdExternoNumerico } from '@/lib/validacion'

const ERROR_DUPLICADA = 'Ese equipo ya tiene esa competición enlazada con este proveedor.'

/**
 * Opciones de crear/editar/borrar (feature #754): los errores que lanzan estas
 * acciones (`ErrorDeNegocio`: temporada cerrada, organizador no habilitado…)
 * se muestran tal cual; los de Postgres no, que llevan nombres de tablas y
 * restricciones — se quedan en el log del servidor, sin detalles.
 */
function opciones(accion: string) {
  return opcionesAccion(accion, { errorSinPermiso: ERROR_NO_ADMIN, duplicado: ERROR_DUPLICADA })
}

/**
 * Feature #754: solo se enlaza una competición con un organizador
 * habilitado en la temporada del equipo (`temporada_organizadores`, #750) —
 * el formulario ya solo ofrece esos; esto lo garantiza en el servidor.
 */
async function errorOrganizadorNoHabilitado(client: PoolClient, equipoId: string, proveedorId: string): Promise<string | null> {
  const { rows } = await client.query(
    `select 1
       from equipos e
       join temporada_organizadores o on o.temporada_id = e.temporada_id
      where e.id = $1 and o.proveedor_id = $2`,
    [equipoId, proveedorId]
  )
  return rows.length > 0 ? null : 'Ese organizador no está habilitado en la temporada: habilítalo en la configuración de la temporada.'
}

export type DatosCompeticion = {
  equipoId: string
  proveedorId: string
  /** `null` cuando el proveedor es manual (sin catálogo) — se genera un id sintético al crear. */
  externalId: string | null
  temporadaExterna: string | null
  categoria: string | null
  genero: string | null
  division: string | null
  grupo: string | null
  nombre: string | null
  /** Tipo de competición del proveedor (issue #501), p. ej. "Federadas"/"Copa CAM" en FMVB — `null` para manual. */
  tipoCompeticion: string | null
  /** Feature #1063: id del equipo propio en el organizador (Clupik); ausente o `null` en el resto. */
  equipoExterno?: string | null
} & ReglasCompeticion

/** El equipo externo, si viene, son solo dígitos (el CHECK de `competiciones.equipo_externo`). */
function errorEquipoExterno(datos: DatosCompeticion): string | null {
  if (datos.equipoExterno == null || esIdExternoNumerico(datos.equipoExterno)) return null
  return 'El equipo elegido en el organizador no es válido.'
}

/**
 * Alta de competición (issue #359, pantalla dentro de `/admin/temporadas/[id]`)
 * — mismo criterio que `crearPartido` (app/admin/temporadas/actions.ts):
 * comprueba `gestionarDeportivo`, lo mismo que pide el RLS de las tablas de
 * competiciones (techdebt #985).
 * `competiciones.external_id` es `NOT NULL`: un alta manual (sin proveedor
 * con catálogo) no tiene uno real, así que se genera uno sintético que no se
 * muestra en ningún sitio de la interfaz.
 */
export async function crearCompeticion(datos: DatosCompeticion): Promise<ResultadoCompeticiones> {
  if (!datos.equipoId) return { ok: false, error: 'Selecciona el equipo.' }
  if (!datos.proveedorId) return { ok: false, error: 'Selecciona el proveedor.' }
  const errorDatos = errorReglasCompeticion(datos) ?? errorEquipoExterno(datos)
  if (errorDatos) return { ok: false, error: errorDatos }

  const externalId = datos.externalId?.trim() || `manual-${randomUUID()}`

  const resultado = await accionConPermiso<ResultadoCompeticiones>(
    'gestionarDeportivo',
    async (client) => {
      const errorTemporada = await errorTemporadaCerrada(client, datos.equipoId)
      if (errorTemporada) throw new ErrorDeNegocio(errorTemporada)

      const errorOrganizador = await errorOrganizadorNoHabilitado(client, datos.equipoId, datos.proveedorId)
      if (errorOrganizador) throw new ErrorDeNegocio(errorOrganizador)

      await client.query(
        `insert into competiciones
           (equipo_id, proveedor_id, external_id, temporada_externa, categoria, genero, division, grupo, nombre, tipo_competicion,
            modalidad, sets_por_partido, fecha_fin, equipo_externo)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [
          datos.equipoId,
          datos.proveedorId,
          externalId,
          datos.temporadaExterna?.trim() || null,
          datos.categoria?.trim() || null,
          datos.genero?.trim() || null,
          datos.division?.trim() || null,
          datos.grupo?.trim() || null,
          datos.nombre?.trim() || null,
          datos.tipoCompeticion?.trim() || null,
          datos.modalidad,
          datos.setsPorPartido,
          datos.fechaFin,
          datos.equipoExterno ?? null,
        ]
      )
      return { ok: true }
    },
    opciones('No se ha podido crear la competición')
  )
  if (resultado.ok) refresh()
  return resultado
}

/**
 * Edición de una competición ya enlazada (issue #489, épica #486) — mismo
 * criterio de autenticación/`es_admin()` que `crearCompeticion`, pero
 * `equipo_id` nunca se toca aquí (cambiarlo equivale a borrar y crear otro
 * enlace, issue #490) y se bloquea por completo si ya hay algún
 * `partidos.estado = 'finalizado'` bajo esta competición — en ese caso solo
 * queda borrarla (#490) o cambiar sus reglas (`actualizarReglasCompeticion`,
 * feature #764). Si el proveedor o el `external_id` resultan
 * distintos a los que tenía, dispara `CompetitionService.sincronizarCompeticion()`
 * justo después de guardar: los partidos ya sincronizados con el vínculo
 * anterior se limpian solos ahí (mismo mecanismo que ya usa esa
 * sincronización para partidos obsoletos, issue #483), así que no hace falta
 * borrarlos aquí a mano. Un fallo de esa sincronización posterior no hace
 * fallar esta acción: la edición del vínculo ya ha quedado guardada, y el
 * error queda visible como cualquier otro (`estado_sync`/`ultimo_error`,
 * reintentable con "Sincronizar ahora").
 */
export async function actualizarCompeticion(competicionId: string, datos: DatosCompeticion): Promise<ResultadoCompeticiones> {
  if (!datos.proveedorId) return { ok: false, error: 'Selecciona el proveedor.' }
  const errorDatos = errorReglasCompeticion(datos) ?? errorEquipoExterno(datos)
  if (errorDatos) return { ok: false, error: errorDatos }

  const externalId = datos.externalId?.trim() || `manual-${randomUUID()}`
  const equipoExterno = datos.equipoExterno ?? null

  const previo = await accionConPermiso(
    'gestionarDeportivo',
    async (client) => {
      const { rows } = await client.query<{ equipo_id: string; proveedor_id: string; external_id: string; equipo_externo: string | null }>(
        'select equipo_id, proveedor_id, external_id, equipo_externo from competiciones where id = $1',
        [competicionId]
      )
      const actual = rows[0]
      if (!actual) throw new ErrorDeNegocio('La competición no existe.')

      const errorTemporada = await errorTemporadaCerrada(client, actual.equipo_id)
      if (errorTemporada) throw new ErrorDeNegocio(errorTemporada)

      const { rows: partidoFinalizadoRows } = await client.query(
        `select 1 from partidos where competicion_id = $1 and estado = 'finalizado' limit 1`,
        [competicionId]
      )
      if (partidoFinalizadoRows.length > 0) {
        throw new ErrorDeNegocio('Ya hay partidos finalizados bajo esta competición: solo se pueden cambiar la modalidad, los sets y la fecha de fin.')
      }

      if (actual.proveedor_id !== datos.proveedorId) {
        const errorOrganizador = await errorOrganizadorNoHabilitado(client, actual.equipo_id, datos.proveedorId)
        if (errorOrganizador) throw new ErrorDeNegocio(errorOrganizador)
      }

      await client.query(
        `update competiciones
            set proveedor_id = $1, external_id = $2, temporada_externa = $3, categoria = $4, genero = $5,
                division = $6, grupo = $7, nombre = $8, tipo_competicion = $9,
                modalidad = $10, sets_por_partido = $11, fecha_fin = $12, equipo_externo = $13
          where id = $14`,
        [
          datos.proveedorId,
          externalId,
          datos.temporadaExterna?.trim() || null,
          datos.categoria?.trim() || null,
          datos.genero?.trim() || null,
          datos.division?.trim() || null,
          datos.grupo?.trim() || null,
          datos.nombre?.trim() || null,
          datos.tipoCompeticion?.trim() || null,
          datos.modalidad,
          datos.setsPorPartido,
          datos.fechaFin,
          equipoExterno,
          competicionId,
        ]
      )

      // Feature #1063: cambiar el equipo elegido en Clupik también cambia qué partidos son los nuestros.
      const cambioVinculo =
        actual.proveedor_id !== datos.proveedorId || actual.external_id !== externalId || actual.equipo_externo !== equipoExterno
      if (!cambioVinculo) return { ok: true as const, adaptador: null, contexto: null }

      const { rows: proveedorRows } = await client.query<{ adaptador: string }>(
        'select adaptador from proveedores_competicion where id = $1',
        [datos.proveedorId]
      )
      return {
        ok: true as const,
        adaptador: proveedorRows[0]?.adaptador ?? null,
        contexto: await contextoDeCompeticion(client, competicionId),
      }
    },
    opciones('No se ha podido actualizar la competición')
  )
  if (!previo.ok) return previo

  // La sincronización va fuera de la transacción: la edición del vínculo ya está guardada.
  try {
    if (previo.adaptador) {
      const servicio = new CompetitionService(construirAdaptador(previo.adaptador, previo.contexto ?? undefined))
      await servicio.sincronizarCompeticion(competicionId)
    }
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido actualizar la competición', { duplicado: ERROR_DUPLICADA })
  }

  refresh()
  return { ok: true }
}

/**
 * Feature #764: modalidad, sets por partido y fecha de fin de una
 * competición, también cuando ya tiene partidos finalizados — entonces el
 * enlace con el organizador no se puede editar (`actualizarCompeticion`,
 * #489), pero estas reglas sí: la fecha de fin se suele poner justo al
 * acabar la competición. No dispara ninguna sincronización.
 */
export async function actualizarReglasCompeticion(competicionId: string, reglas: ReglasCompeticion): Promise<ResultadoCompeticiones> {
  const errorReglas = errorReglasCompeticion(reglas)
  if (errorReglas) return { ok: false, error: errorReglas }

  const resultado = await accionConPermiso<ResultadoCompeticiones>(
    'gestionarDeportivo',
    async (client) => {
      const { rows } = await client.query<{ equipo_id: string }>('select equipo_id from competiciones where id = $1', [competicionId])
      if (!rows[0]) throw new ErrorDeNegocio('La competición no existe.')

      const errorTemporada = await errorTemporadaCerrada(client, rows[0].equipo_id)
      if (errorTemporada) throw new ErrorDeNegocio(errorTemporada)

      await client.query(
        `update competiciones
            set modalidad = $1, sets_por_partido = $2, fecha_fin = $3
          where id = $4`,
        [reglas.modalidad, reglas.setsPorPartido, reglas.fechaFin, competicionId]
      )
      return { ok: true }
    },
    opciones('No se ha podido actualizar la competición')
  )
  if (resultado.ok) refresh()
  return resultado
}

/**
 * Borrado de una competición ya enlazada (issue #490, épica #486) — única
 * vía para corregir un enlace mal hecho una vez ya hay partidos finalizados
 * bajo él (la edición queda bloqueada, `actualizarCompeticion`). Mismo
 * criterio de autenticación/`es_admin()`/temporada abierta que el resto de
 * acciones de este archivo.
 *
 * `clasificaciones` y `historial_sincronizaciones_competicion` cascadean
 * solos por FK (`ON DELETE CASCADE`), pero `partidos.competicion_id` es
 * `ON DELETE SET NULL` — así que hay que borrar explícitamente sus
 * `eventos`/`partidos` (jugados o no, sin filtrar por `estado` ni por
 * `origen`) antes de borrar la fila de `competiciones`, o el join ya no
 * encontraría nada. Mismo patrón de `delete from eventos using partidos`
 * que ya usa `CompetitionService.sincronizarCompeticion()` para partidos
 * obsoletos (issue #483), aquí sin el filtro por `external_id`: se borra
 * todo lo que cuelgue de esta competición, no solo lo obsoleto. Al borrar
 * `eventos` cascadean también `incidencias`, `operaciones`,
 * `asistencias_evento` y `sesiones` de esos partidos.
 */
export async function borrarCompeticion(competicionId: string): Promise<ResultadoCompeticiones> {
  const resultado = await accionConPermiso<ResultadoCompeticiones>(
    'gestionarDeportivo',
    async (client) => {
      const { rows } = await client.query<{ equipo_id: string }>(
        'select equipo_id from competiciones where id = $1',
        [competicionId]
      )
      const actual = rows[0]
      if (!actual) throw new ErrorDeNegocio('La competición no existe.')

      const errorTemporada = await errorTemporadaCerrada(client, actual.equipo_id)
      if (errorTemporada) throw new ErrorDeNegocio(errorTemporada)

      await client.query(
        `delete from eventos using partidos
           where partidos.evento_id = eventos.id
             and partidos.competicion_id = $1`,
        [competicionId]
      )

      await client.query('delete from competiciones where id = $1', [competicionId])

      return { ok: true }
    },
    opciones('No se ha podido borrar la competición')
  )
  if (resultado.ok) refresh()
  return resultado
}
