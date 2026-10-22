'use server'

import { refresh } from 'next/cache'
import { randomUUID } from 'node:crypto'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { errorTemporadaCerrada } from '@/lib/db/comprobarTemporadaAbierta'
import { CompetitionService } from '@/lib/competiciones/CompetitionService'
import { construirAdaptador } from '@/lib/competiciones/proveedores/construirAdaptador'
import { contextoDeCompeticion } from '@/lib/competiciones/contextoOrganizador'
import { errorReglasCompeticion, type ReglasCompeticion } from '@/lib/competiciones/reglasCompeticion'
import type { PoolClient } from 'pg'
import { ERROR_NO_ADMIN, type ResultadoCompeticiones } from './competicionesResultado'

const ERROR_DUPLICADA = 'Ese equipo ya tiene esa competición enlazada con este proveedor.'

/**
 * Mensaje de un fallo de crear/editar/borrar (feature #754): los errores
 * que lanzan estas acciones (temporada cerrada, organizador no habilitado…)
 * se muestran tal cual; los de Postgres (con `code`) no, que llevan nombres
 * de tablas y restricciones — se quedan en el log del servidor.
 */
function mensajeDeFallo(prefijo: string, error: unknown): string {
  const pgError = error as { code?: string; message?: string }
  if (pgError.code === '23505') return ERROR_DUPLICADA
  if (pgError.code) {
    console.error(prefijo, error)
    return `${prefijo}. Inténtalo de nuevo.`
  }
  return `${prefijo}: ${pgError.message}`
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
} & ReglasCompeticion

/**
 * Alta de competición (issue #359, pantalla dentro de `/admin/temporadas/[id]`)
 * — mismo criterio que `crearPartido` (app/admin/temporadas/actions.ts):
 * `es_admin()` es la única barrera real, las 5 tablas de Competiciones siguen
 * en deny-all para PostgREST (docs/DATABASE.md, decisión confirmada al
 * abordar esta issue: no aporta nada real, admin opera vía `lib/db/`).
 * `competiciones.external_id` es `NOT NULL`: un alta manual (sin proveedor
 * con catálogo) no tiene uno real, así que se genera uno sintético que no se
 * muestra en ningún sitio de la interfaz.
 */
export async function crearCompeticion(datos: DatosCompeticion): Promise<ResultadoCompeticiones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  if (!datos.equipoId) return { ok: false, error: 'Selecciona el equipo.' }
  if (!datos.proveedorId) return { ok: false, error: 'Selecciona el proveedor.' }
  const errorReglas = errorReglasCompeticion(datos)
  if (errorReglas) return { ok: false, error: errorReglas }

  const externalId = datos.externalId?.trim() || `manual-${randomUUID()}`

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return false

      const errorTemporada = await errorTemporadaCerrada(client, datos.equipoId)
      if (errorTemporada) throw new Error(errorTemporada)

      const errorOrganizador = await errorOrganizadorNoHabilitado(client, datos.equipoId, datos.proveedorId)
      if (errorOrganizador) throw new Error(errorOrganizador)

      await client.query(
        `insert into competiciones
           (equipo_id, proveedor_id, external_id, temporada_externa, categoria, genero, division, grupo, nombre, tipo_competicion,
            modalidad, sets_por_partido, fecha_fin)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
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
        ]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    refresh()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mensajeDeFallo('No se ha podido crear la competición', error) }
  }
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
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  if (!datos.proveedorId) return { ok: false, error: 'Selecciona el proveedor.' }
  const errorReglas = errorReglasCompeticion(datos)
  if (errorReglas) return { ok: false, error: errorReglas }

  const externalId = datos.externalId?.trim() || `manual-${randomUUID()}`

  try {
    const resultado = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return { esAdmin: false as const, adaptador: null, contexto: null }

      const { rows } = await client.query<{ equipo_id: string; proveedor_id: string; external_id: string }>(
        'select equipo_id, proveedor_id, external_id from competiciones where id = $1',
        [competicionId]
      )
      const actual = rows[0]
      if (!actual) throw new Error('La competición no existe.')

      const errorTemporada = await errorTemporadaCerrada(client, actual.equipo_id)
      if (errorTemporada) throw new Error(errorTemporada)

      const { rows: partidoFinalizadoRows } = await client.query(
        `select 1 from partidos where competicion_id = $1 and estado = 'finalizado' limit 1`,
        [competicionId]
      )
      if (partidoFinalizadoRows.length > 0) {
        throw new Error('Ya hay partidos finalizados bajo esta competición: solo se pueden cambiar la modalidad, los sets y la fecha de fin.')
      }

      if (actual.proveedor_id !== datos.proveedorId) {
        const errorOrganizador = await errorOrganizadorNoHabilitado(client, actual.equipo_id, datos.proveedorId)
        if (errorOrganizador) throw new Error(errorOrganizador)
      }

      await client.query(
        `update competiciones
            set proveedor_id = $1, external_id = $2, temporada_externa = $3, categoria = $4, genero = $5,
                division = $6, grupo = $7, nombre = $8, tipo_competicion = $9,
                modalidad = $10, sets_por_partido = $11, fecha_fin = $12, updated_at = now()
          where id = $13`,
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
          competicionId,
        ]
      )

      const cambioVinculo = actual.proveedor_id !== datos.proveedorId || actual.external_id !== externalId
      if (!cambioVinculo) return { esAdmin: true as const, adaptador: null, contexto: null }

      const { rows: proveedorRows } = await client.query<{ adaptador: string }>(
        'select adaptador from proveedores_competicion where id = $1',
        [datos.proveedorId]
      )
      return {
        esAdmin: true as const,
        adaptador: proveedorRows[0]?.adaptador ?? null,
        contexto: await contextoDeCompeticion(client, competicionId),
      }
    }, usuarioId)

    if (!resultado.esAdmin) return { ok: false, error: ERROR_NO_ADMIN }

    if (resultado.adaptador) {
      const servicio = new CompetitionService(construirAdaptador(resultado.adaptador, resultado.contexto ?? undefined))
      await servicio.sincronizarCompeticion(competicionId)
    }

    refresh()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mensajeDeFallo('No se ha podido actualizar la competición', error) }
  }
}

/**
 * Feature #764: modalidad, sets por partido y fecha de fin de una
 * competición, también cuando ya tiene partidos finalizados — entonces el
 * enlace con el organizador no se puede editar (`actualizarCompeticion`,
 * #489), pero estas reglas sí: la fecha de fin se suele poner justo al
 * acabar la competición. No dispara ninguna sincronización.
 */
export async function actualizarReglasCompeticion(competicionId: string, reglas: ReglasCompeticion): Promise<ResultadoCompeticiones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  const errorReglas = errorReglasCompeticion(reglas)
  if (errorReglas) return { ok: false, error: errorReglas }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return false

      const { rows } = await client.query<{ equipo_id: string }>('select equipo_id from competiciones where id = $1', [competicionId])
      if (!rows[0]) throw new Error('La competición no existe.')

      const errorTemporada = await errorTemporadaCerrada(client, rows[0].equipo_id)
      if (errorTemporada) throw new Error(errorTemporada)

      await client.query(
        `update competiciones
            set modalidad = $1, sets_por_partido = $2, fecha_fin = $3, updated_at = now()
          where id = $4`,
        [reglas.modalidad, reglas.setsPorPartido, reglas.fechaFin, competicionId]
      )
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    refresh()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mensajeDeFallo('No se ha podido actualizar la competición', error) }
  }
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
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const resultado = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return { esAdmin: false as const }

      const { rows } = await client.query<{ equipo_id: string }>(
        'select equipo_id from competiciones where id = $1',
        [competicionId]
      )
      const actual = rows[0]
      if (!actual) throw new Error('La competición no existe.')

      const errorTemporada = await errorTemporadaCerrada(client, actual.equipo_id)
      if (errorTemporada) throw new Error(errorTemporada)

      await client.query(
        `delete from eventos using partidos
           where partidos.evento_id = eventos.id
             and partidos.competicion_id = $1`,
        [competicionId]
      )

      await client.query('delete from competiciones where id = $1', [competicionId])

      return { esAdmin: true as const }
    }, usuarioId)

    if (!resultado.esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    refresh()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mensajeDeFallo('No se ha podido borrar la competición', error) }
  }
}
