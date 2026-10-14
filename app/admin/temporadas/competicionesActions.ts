'use server'

import { randomUUID } from 'node:crypto'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { errorTemporadaCerrada, errorTemporadaCerradaPorId } from '@/lib/db/comprobarTemporadaAbierta'
import { CompetitionService, type ResultadoBusquedaCatalogo } from '@/lib/competiciones/CompetitionService'
import { construirAdaptador } from '@/lib/competiciones/proveedores/construirAdaptador'
import { sincronizarCompeticionesDeTemporada } from '@/lib/competiciones/sincronizarCompeticionesActivas'
import { contextoDeCompeticion, contextoDeTemporada, enlaceSiFaltanDatos } from '@/lib/competiciones/contextoOrganizador'
import { obtenerFilasClasificacion, type FilaClasificacion } from '@/lib/competiciones/obtenerClasificaciones'
import type { CompetitionProvider, ContextoOrganizador, OpcionCatalogoExterno } from '@/lib/competiciones/proveedores/CompetitionProvider'
import { errorReglasCompeticion, type ReglasCompeticion } from '@/lib/competiciones/reglasCompeticion'
import type { PoolClient } from 'pg'

/**
 * `enlace` (feature #751): la temporada en la que completar los datos del
 * club del organizador, cuando el error es que faltan — para el «Ir a la
 * temporada» de las pantallas que no son esa temporada.
 */
export type ResultadoCompeticiones = { ok: true } | { ok: false; error: string; enlace?: string }

/** Añade `enlace` a un resultado fallido si el motivo puede ser que faltan los datos del organizador. */
function conEnlace(
  resultado: { ok: true } | { ok: false; error: string },
  adaptador: string,
  contexto: ContextoOrganizador | null
): ResultadoCompeticiones {
  if (resultado.ok) return resultado
  const enlace = enlaceSiFaltanDatos(adaptador, contexto)
  return enlace ? { ...resultado, enlace } : resultado
}

const ERROR_NO_ADMIN = 'Solo un administrador puede hacer esto.'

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
    return { ok: true }
  } catch (error) {
    return { ok: false, error: mensajeDeFallo('No se ha podido borrar la competición', error) }
  }
}

/**
 * Refresca `catalogo_competiciones_proveedor` para un proveedor con catálogo
 * (issue #359) — construye el adaptador a partir de `proveedores_competicion.adaptador`
 * (`construirAdaptador`, nunca `CompetitionService` sabe de adaptadores
 * concretos) y delega en `CompetitionService.actualizarCatalogo()`. El
 * segundo argumento de `actualizarCatalogo` solo importa para adaptadores que
 * lo usen — hoy ninguno de los dos ya conectados (`ManualAdapter`/`FMVBAdapter`,
 * este calcula su propia temporada vigente) lo necesita, se pasa el nombre
 * del proveedor únicamente por trazabilidad en logs futuros.
 *
 * Feature #751: el catálogo se descubre con los datos del club de
 * `temporadaId` (la temporada en cuya pantalla se está enlazando).
 */
export async function actualizarCatalogoDeProveedor(proveedorId: string, temporadaId: string): Promise<ResultadoCompeticiones> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const previo = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return { esAdmin: false as const, proveedor: null, contexto: null }

      // Feature #754: en una temporada cerrada no se enlaza nada, así que
      // tampoco se descubre su catálogo.
      const errorTemporada = await errorTemporadaCerradaPorId(client, temporadaId)
      if (errorTemporada) throw new Error(errorTemporada)

      const { rows } = await client.query<{ adaptador: string; nombre: string }>(
        'select adaptador, nombre from proveedores_competicion where id = $1 and activo = true',
        [proveedorId]
      )
      return {
        esAdmin: true as const,
        proveedor: rows[0] ?? null,
        contexto: await contextoDeTemporada(client, temporadaId, proveedorId),
      }
    }, usuarioId)

    if (!previo.esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    if (!previo.proveedor) return { ok: false, error: 'El proveedor no existe o no está activo.' }
    if (!previo.contexto) return { ok: false, error: 'La temporada no existe.' }

    const { adaptador, nombre } = previo.proveedor
    const servicio = new CompetitionService(construirAdaptador(adaptador, previo.contexto))
    return conEnlace(await servicio.actualizarCatalogo(proveedorId, nombre), adaptador, previo.contexto)
  } catch (error) {
    return { ok: false, error: 'No se ha podido actualizar el catálogo: ' + (error as Error).message }
  }
}

/**
 * Comprueba `es_admin()` y resuelve el `adaptador` de un proveedor activo, en
 * una sola transacción — compartido por `buscarCompeticionPorIdAction()` y
 * `explorarCatalogoAction()` (issue #524), mismo criterio ya usado por
 * `actualizarCatalogoDeProveedor()`/`sincronizarCompeticionAction()`.
 */
async function resolverProveedorActivoComoAdmin(
  usuarioId: string,
  proveedorId: string
): Promise<{ esAdmin: boolean; adaptador: string | null }> {
  return conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return { esAdmin: false, adaptador: null }

    const { rows } = await client.query<{ adaptador: string }>(
      'select adaptador from proveedores_competicion where id = $1 and activo = true',
      [proveedorId]
    )
    return { esAdmin: true, adaptador: rows[0]?.adaptador ?? null }
  }, usuarioId)
}

/**
 * Busca una competición del proveedor por su id externo y, si existe, la
 * añade a `catalogo_competiciones_proveedor` (issue #524) — resuelve el grupo
 * que el admin ha localizado navegando `ExploradorCatalogoCompleto` (nunca un
 * id escrito a mano), vía de escape cuando "Actualizar catálogo" no trae una
 * competición que el club sí tiene asignada en la federación (relación
 * equipo↔club↔grupo perdida en el sistema del proveedor, sin que la propia
 * competición deje de existir).
 */
export async function buscarCompeticionPorIdAction(proveedorId: string, externalId: string): Promise<ResultadoBusquedaCatalogo> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  const idBuscado = externalId.trim()
  if (!idBuscado) return { ok: false, error: 'Escribe el id de la competición.' }

  try {
    const previo = await resolverProveedorActivoComoAdmin(usuarioId, proveedorId)
    if (!previo.esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    if (!previo.adaptador) return { ok: false, error: 'El proveedor no existe o no está activo.' }

    const servicio = new CompetitionService(construirAdaptador(previo.adaptador))
    return await servicio.buscarCompeticionPorId(proveedorId, idBuscado)
  } catch (error) {
    return { ok: false, error: 'No se ha podido buscar la competición: ' + (error as Error).message }
  }
}

export type NivelCatalogoCompleto = 'tipos' | 'competiciones' | 'divisiones' | 'fases' | 'grupos'
export type ResultadoExploracionCatalogo = { ok: true; opciones: OpcionCatalogoExterno[] } | { ok: false; error: string }

const SIN_SOPORTE_EXPLORACION = 'Este proveedor no admite explorar su catálogo completo.'

function explorarNivel(provider: CompetitionProvider, nivel: NivelCatalogoCompleto, idPadre: string | undefined): Promise<OpcionCatalogoExterno[]> {
  switch (nivel) {
    case 'tipos':
      if (!provider.listarTiposCatalogo) throw new Error(SIN_SOPORTE_EXPLORACION)
      return provider.listarTiposCatalogo()
    case 'competiciones':
      if (!provider.listarCompeticionesDeTipo) throw new Error(SIN_SOPORTE_EXPLORACION)
      return provider.listarCompeticionesDeTipo(idPadre ?? '')
    case 'divisiones':
      if (!provider.listarDivisionesDeCompeticion) throw new Error(SIN_SOPORTE_EXPLORACION)
      return provider.listarDivisionesDeCompeticion(idPadre ?? '')
    case 'fases':
      if (!provider.listarFasesDeDivision) throw new Error(SIN_SOPORTE_EXPLORACION)
      return provider.listarFasesDeDivision(idPadre ?? '')
    case 'grupos':
      if (!provider.listarGruposDeFase) throw new Error(SIN_SOPORTE_EXPLORACION)
      return provider.listarGruposDeFase(idPadre ?? '')
  }
}

/**
 * Exploración en cascada del catálogo completo de un proveedor (issue #524)
 * — un nivel por llamada (Tipo → Competición → División → Fase → Grupo),
 * consumido por `ExploradorCatalogoCompleto`. Vía de escape cuando
 * "Actualizar catálogo" (limitado a lo que el proveedor asocia al club) no
 * trae una competición que el club sí tiene de verdad. `idPadre` es el id
 * elegido en el nivel anterior (ausente solo para `nivel: 'tipos'`, el
 * primero). El grupo final que el admin elige se resuelve por separado con
 * `buscarCompeticionPorIdAction()`, que además lo cachea en
 * `catalogo_competiciones_proveedor`.
 */
export async function explorarCatalogoAction(
  proveedorId: string,
  nivel: NivelCatalogoCompleto,
  idPadre?: string
): Promise<ResultadoExploracionCatalogo> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const previo = await resolverProveedorActivoComoAdmin(usuarioId, proveedorId)
    if (!previo.esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    if (!previo.adaptador) return { ok: false, error: 'El proveedor no existe o no está activo.' }

    const opciones = await explorarNivel(construirAdaptador(previo.adaptador), nivel, idPadre)
    return { ok: true, opciones }
  } catch (error) {
    return { ok: false, error: 'No se ha podido explorar el catálogo: ' + (error as Error).message }
  }
}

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
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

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
      if (errorTemporada) throw new Error(errorTemporada)

      return { esAdmin: true as const, adaptador: rows[0].adaptador, contexto: await contextoDeCompeticion(client, competicionId) }
    }, usuarioId)

    if (!previo.esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    if (!previo.adaptador) return { ok: false, error: 'La competición no existe.' }

    const servicio = new CompetitionService(construirAdaptador(previo.adaptador, previo.contexto ?? undefined))
    return conEnlace(await servicio.sincronizarCompeticion(competicionId), previo.adaptador, previo.contexto)
  } catch (error) {
    return { ok: false, error: 'No se ha podido sincronizar: ' + (error as Error).message }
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
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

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
      if (!partido) throw new Error('El partido no existe.')

      if (
        partido.origen !== 'sincronizado' ||
        !partido.competicion_id ||
        !partido.proveedor_activo ||
        partido.adaptador === 'manual'
      ) {
        throw new Error('El resultado de este partido no se sincroniza con ninguna federación.')
      }
      // Feature #799: con un resultado manual sigue pudiendo pedirse el oficial.
      if ((partido.estado === 'finalizado' && !partido.resultado_manual) || partido.estado === 'cancelado') {
        throw new Error('Este partido ya está finalizado o cancelado.')
      }
      if (!partido.empezado) {
        throw new Error('Solo se puede actualizar el resultado de un partido que ya ha empezado.')
      }
      if (partido.sincronizada_hace_poco) {
        throw new Error(
          `El resultado se ha actualizado hace menos de ${MINUTOS_ESPERA_ACTUALIZAR_RESULTADO} minutos. Inténtalo de nuevo más tarde.`
        )
      }

      const errorTemporada = await errorTemporadaCerrada(client, partido.equipo_id!)
      if (errorTemporada) throw new Error(errorTemporada)

      return {
        esAdmin: true as const,
        competicionId: partido.competicion_id,
        adaptador: partido.adaptador!,
        contexto: await contextoDeCompeticion(client, partido.competicion_id),
      }
    }, usuarioId)

    if (!previo.esAdmin) return { ok: false, error: ERROR_NO_ADMIN }

    const servicio = new CompetitionService(construirAdaptador(previo.adaptador, previo.contexto ?? undefined))
    return conEnlace(await servicio.sincronizarCompeticion(previo.competicionId), previo.adaptador, previo.contexto)
  } catch (error) {
    return { ok: false, error: (error as Error).message }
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
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return false

      const errorTemporada = await errorTemporadaCerradaPorId(client, temporadaId)
      if (errorTemporada) throw new Error(errorTemporada)

      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }

    const resultados = await sincronizarCompeticionesDeTemporada(temporadaId)
    const errores = resultados.filter((r) => !r.resultado.ok).length
    return { ok: true, sincronizadas: resultados.length, errores }
  } catch (error) {
    return { ok: false, error: (error as Error).message }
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
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const filas = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return null
      return obtenerFilasClasificacion(client, competicionId)
    }, usuarioId)

    if (!filas) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true, filas }
  } catch (error) {
    console.error('No se ha podido cargar la clasificación', error)
    return { ok: false, error: 'No se ha podido cargar la clasificación. Inténtalo de nuevo.' }
  }
}
