import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { errorTemporadaCerradaPorId } from '@/lib/db/comprobarTemporadaAbierta'
import { coloresDeLiga, type ColoresLiga } from './coloresLiga'
import type { ReglasLiga } from './reglasLiga'

/**
 * Lecturas y escrituras de las ligas del club (feature #828, Torneos y
 * Ligas). Una liga es una fila de `proveedores_competicion` con
 * `tipo`/`adaptador` = 'liga' (un organizador más, como FMVB o RFEVB) y su
 * edición en una temporada, una fila de `liga_ediciones` con sus reglas. El
 * permiso (`gestionarDeportivo`) lo comprueba el llamante (Server Actions de
 * app/admin/ligas/actions.ts).
 */

export type EdicionLiga = {
  id: string
  temporadaId: string
  temporadaNombre: string
  reglas: ReglasLiga
}

export type Liga = {
  /** `proveedores_competicion.id`: la liga es ese proveedor. */
  id: string
  nombre: string
  logoUrl: string | null
  /** Identidad de la página pública de sus actas (feature #1026). */
  colores: ColoresLiga
  ediciones: EdicionLiga[]
}

export type TemporadaOpcion = { id: string; nombre: string; cerrada: boolean }

type FilaEdicion = {
  id: string
  proveedor_id: string
  temporada_id: string
  temporada_nombre: string
  sets_partido: number
  puntos_set: number
  puntos_set_decisivo: number
  diferencia_minima: number
  duracion_partido_min: number
  tiempos_muertos_set: number
}

const SELECT_EDICIONES = `select e.id, e.proveedor_id, e.temporada_id, t.nombre as temporada_nombre,
         e.sets_partido, e.puntos_set, e.puntos_set_decisivo, e.diferencia_minima, e.duracion_partido_min,
         e.tiempos_muertos_set
    from liga_ediciones e
    join temporadas t on t.id = e.temporada_id`

function aEdicion(fila: FilaEdicion): EdicionLiga {
  return {
    id: fila.id,
    temporadaId: fila.temporada_id,
    temporadaNombre: fila.temporada_nombre,
    reglas: {
      setsPartido: fila.sets_partido,
      puntosSet: fila.puntos_set,
      puntosSetDecisivo: fila.puntos_set_decisivo,
      diferenciaMinima: fila.diferencia_minima,
      duracionPartidoMin: fila.duracion_partido_min,
      tiemposMuertosSet: fila.tiempos_muertos_set,
    },
  }
}

/** Todas las ligas por nombre, con sus ediciones de la temporada más reciente a la más antigua. */
export async function obtenerLigas(client: PoolClient): Promise<Liga[]> {
  const { rows: ligas } = await client.query<{
    id: string
    nombre: string
    logo_url: string | null
    color_primario: string | null
    color_secundario: string | null
  }>(
    `select id, nombre, logo_url, color_primario, color_secundario from proveedores_competicion where tipo = 'liga' order by nombre`
  )
  const { rows: ediciones } = await client.query<FilaEdicion>(
    `${SELECT_EDICIONES} order by t.fecha_inicio desc, t.created_at desc`
  )
  return ligas.map((liga) => ({
    id: liga.id,
    nombre: liga.nombre,
    logoUrl: liga.logo_url,
    colores: coloresDeLiga(liga.color_primario, liga.color_secundario),
    ediciones: ediciones.filter((e) => e.proveedor_id === liga.id).map(aEdicion),
  }))
}

/** Temporadas en las que se puede crear una edición, la más reciente primero. */
export async function obtenerTemporadasParaLigas(client: PoolClient): Promise<TemporadaOpcion[]> {
  const { rows } = await client.query<TemporadaOpcion>(
    'select id, nombre, cerrada from temporadas order by fecha_inicio desc, created_at desc'
  )
  return rows
}

async function esLiga(client: PoolClient, proveedorId: string): Promise<boolean> {
  const { rows } = await client.query(`select 1 from proveedores_competicion where id = $1 and tipo = 'liga'`, [proveedorId])
  return rows.length > 0
}

async function nombreEnUso(client: PoolClient, nombre: string, excluirId: string | null): Promise<boolean> {
  const { rows } = await client.query(
    `select 1 from proveedores_competicion where lower(nombre) = lower($1) and ($2::uuid is null or id <> $2) limit 1`,
    [nombre, excluirId]
  )
  return rows.length > 0
}

const ERROR_NOMBRE_EN_USO = 'Ya existe un organizador con ese nombre.'
const ERROR_NO_EXISTE = 'La liga ya no existe. Recarga la página.'

/**
 * Da de alta la liga como proveedor de competición. `code` es único: se
 * deriva de un identificador aleatorio, no del nombre (que se puede editar).
 */
export async function crearLiga(
  client: PoolClient,
  nombre: string,
  logoUrl: string,
  colores: ColoresLiga
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (await nombreEnUso(client, nombre, null)) return { ok: false, error: ERROR_NOMBRE_EN_USO }
  const { rows } = await client.query<{ id: string }>(
    `insert into proveedores_competicion (code, nombre, tipo, adaptador, activo, logo_url, color_primario, color_secundario)
     values ($1, $2, 'liga', 'liga', true, $3, $4, $5)
     returning id`,
    [`liga-${randomUUID().slice(0, 8)}`, nombre, logoUrl, colores.primario, colores.secundario]
  )
  return { ok: true, id: rows[0].id }
}

/**
 * Cambia el nombre, los colores (`null`: sin color propio) y, si llega, el logotipo. Devuelve el logotipo anterior
 * cuando se ha sustituido (para borrarlo del bucket una vez confirmado).
 */
export async function actualizarLiga(
  client: PoolClient,
  id: string,
  nombre: string,
  logoUrl: string | null,
  colores: ColoresLiga
): Promise<{ ok: true; logoAnterior: string | null } | { ok: false; error: string }> {
  const { rows } = await client.query<{ logo_url: string | null }>(
    `select logo_url from proveedores_competicion where id = $1 and tipo = 'liga' for update`,
    [id]
  )
  if (rows.length === 0) return { ok: false, error: ERROR_NO_EXISTE }
  if (await nombreEnUso(client, nombre, id)) return { ok: false, error: ERROR_NOMBRE_EN_USO }
  await client.query(
    `update proveedores_competicion
        set nombre = $2, logo_url = coalesce($3, logo_url), color_primario = $4, color_secundario = $5
      where id = $1`,
    [id, nombre, logoUrl, colores.primario, colores.secundario]
  )
  return { ok: true, logoAnterior: logoUrl && rows[0].logo_url !== logoUrl ? rows[0].logo_url : null }
}

/** Alta de la edición de la liga en una temporada abierta (una por liga y temporada). */
export async function crearEdicion(
  client: PoolClient,
  ligaId: string,
  temporadaId: string,
  reglas: ReglasLiga
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await esLiga(client, ligaId))) return { ok: false, error: ERROR_NO_EXISTE }
  const errorTemporada = await errorTemporadaCerradaPorId(client, temporadaId)
  if (errorTemporada) return { ok: false, error: errorTemporada }
  const { rowCount } = await client.query(
    `insert into liga_ediciones
       (proveedor_id, temporada_id, sets_partido, puntos_set, puntos_set_decisivo, diferencia_minima, duracion_partido_min,
        tiempos_muertos_set)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     on conflict (proveedor_id, temporada_id) do nothing`,
    [
      ligaId,
      temporadaId,
      reglas.setsPartido,
      reglas.puntosSet,
      reglas.puntosSetDecisivo,
      reglas.diferenciaMinima,
      reglas.duracionPartidoMin,
      reglas.tiemposMuertosSet,
    ]
  )
  if (rowCount === 0) return { ok: false, error: 'La liga ya tiene una edición en esa temporada.' }
  return { ok: true }
}

/** Cambia las reglas de una edición; en una temporada cerrada no se admite. */
export async function actualizarEdicion(
  client: PoolClient,
  edicionId: string,
  reglas: ReglasLiga
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { rows } = await client.query<{ temporada_id: string }>(
    'select temporada_id from liga_ediciones where id = $1 for update',
    [edicionId]
  )
  if (rows.length === 0) return { ok: false, error: 'La edición ya no existe. Recarga la página.' }
  const errorTemporada = await errorTemporadaCerradaPorId(client, rows[0].temporada_id)
  if (errorTemporada) return { ok: false, error: errorTemporada }
  await client.query(
    `update liga_ediciones
        set sets_partido = $2, puntos_set = $3, puntos_set_decisivo = $4, diferencia_minima = $5,
            duracion_partido_min = $6, tiempos_muertos_set = $7
      where id = $1`,
    [edicionId, reglas.setsPartido, reglas.puntosSet, reglas.puntosSetDecisivo, reglas.diferenciaMinima, reglas.duracionPartidoMin, reglas.tiemposMuertosSet]
  )
  return { ok: true }
}

/**
 * Borra una liga (feature #851) si ninguna de sus ediciones tiene partidos
 * finalizados ni está configurada como organizador de una temporada. Se
 * borran antes las ediciones (con sus participantes y partidos) para que los
 * clubs, que los participantes referencian, queden libres. Devuelve las
 * imágenes (logotipo y escudos) para retirarlas del bucket.
 */
export async function eliminarLiga(client: PoolClient, id: string): Promise<{ ok: true; imagenes: (string | null)[] } | { ok: false; error: string }> {
  const { rows } = await client.query<{ logo_url: string | null }>(
    `select logo_url from proveedores_competicion where id = $1 and tipo = 'liga' for update`,
    [id]
  )
  if (rows.length === 0) return { ok: false, error: ERROR_NO_EXISTE }
  const { rows: resultados } = await client.query(
    `select 1 from liga_partidos lp join liga_ediciones e on e.id = lp.edicion_id
      where e.proveedor_id = $1 and lp.estado = 'finalizado' limit 1`,
    [id]
  )
  if (resultados.length > 0) return { ok: false, error: 'No se puede borrar una liga con resultados confirmados.' }
  const { rows: usos } = await client.query(
    `select 1 from temporada_organizadores where proveedor_id = $1
     union all select 1 from competiciones where proveedor_id = $1 limit 1`,
    [id]
  )
  if (usos.length > 0) return { ok: false, error: 'La liga está configurada como organizador en una temporada. Quítala de allí antes de borrarla.' }
  const { rows: escudos } = await client.query<{ escudo_url: string | null }>('select escudo_url from liga_clubes where proveedor_id = $1', [id])
  // Partidos y jornadas referencian a participantes y pabellones sin cascada: van antes.
  const ediciones = 'select id from liga_ediciones where proveedor_id = $1'
  await client.query(`delete from liga_partidos where edicion_id in (${ediciones})`, [id])
  await client.query(`delete from liga_jornadas where edicion_id in (${ediciones})`, [id])
  await client.query('delete from liga_ediciones where proveedor_id = $1', [id])
  await client.query('delete from liga_clubes where proveedor_id = $1', [id])
  await client.query('delete from proveedores_competicion where id = $1', [id])
  return { ok: true, imagenes: [rows[0].logo_url, ...escudos.map((e) => e.escudo_url)] }
}
