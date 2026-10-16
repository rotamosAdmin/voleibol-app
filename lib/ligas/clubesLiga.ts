import type { PoolClient } from 'pg'
import { edicionAbierta } from './edicionLiga'
import type { DatosClubLiga } from './clubesLigaValidacion'

/**
 * Clubs de una liga (feature #851): se administran en la pestaña «Clubs
 * participantes» de la edición. Un club pertenece a la liga (`liga_clubes`,
 * vale para todas sus ediciones) y lleva escudo y contacto opcionales; sus
 * equipos son los participantes de la edición. El club propio aparece como
 * uno más, solo lectura: escudo de Ajustes › Identidad y nombre del club de
 * la app. El permiso (`gestionarDeportivo`) lo comprueba el llamante.
 */

export type ClubLiga = {
  /** `liga_clubes.id`; `null` en el club propio mientras ninguno de sus equipos participa en la liga. */
  id: number | null
  nombre: string
  escudoUrl: string | null
  contactoPersona: string | null
  contactoEmail: string | null
  contactoNotas: string | null
  propio: boolean
}

type Resultado = { ok: true } | { ok: false; error: string }

const ERROR_CLUB = 'El club ya no existe. Recarga la página.'
const ERROR_NOMBRE_EN_USO = 'Ya existe un club con ese nombre en la liga.'

const normalizar = (nombre: string) => nombre.trim().toLowerCase()

/** Clubs de la liga de la edición: el propio primero y luego los demás por nombre. */
export async function obtenerClubesLiga(client: PoolClient, edicionId: string): Promise<ClubLiga[]> {
  const { rows: propio } = await client.query<{ nombre: string; escudo_url: string | null }>(
    'select nombre, escudo_url from clubes where id = club_unico_id()'
  )
  const { rows } = await client.query<{
    id: number
    nombre: string
    escudo_url: string | null
    contacto_persona: string | null
    contacto_email: string | null
    contacto_notas: string | null
  }>(
    `select lc.id, lc.nombre, lc.escudo_url, lc.contacto_persona, lc.contacto_email, lc.contacto_notas
       from liga_clubes lc
       join liga_ediciones e on e.proveedor_id = lc.proveedor_id
      where e.id = $1
      order by lower(lc.nombre)`,
    [edicionId]
  )
  const nombrePropio = propio[0]?.nombre ?? ''
  const sinContacto = { contactoPersona: null, contactoEmail: null, contactoNotas: null }
  const clubes: ClubLiga[] = rows.map((fila) =>
    normalizar(fila.nombre) === normalizar(nombrePropio)
      ? { id: fila.id, nombre: fila.nombre, escudoUrl: propio[0]?.escudo_url ?? null, ...sinContacto, propio: true }
      : {
          id: fila.id,
          nombre: fila.nombre,
          escudoUrl: fila.escudo_url,
          contactoPersona: fila.contacto_persona,
          contactoEmail: fila.contacto_email,
          contactoNotas: fila.contacto_notas,
          propio: false,
        }
  )
  if (propio[0] && !clubes.some((c) => c.propio)) {
    clubes.push({ id: null, nombre: nombrePropio, escudoUrl: propio[0].escudo_url, ...sinContacto, propio: true })
  }
  return clubes.sort((a, b) => Number(b.propio) - Number(a.propio) || normalizar(a.nombre).localeCompare(normalizar(b.nombre)))
}

/** Edición abierta y su liga, o el error que devolver. */
async function contexto(client: PoolClient, edicionId: string): Promise<{ ok: true; proveedorId: string } | { ok: false; error: string }> {
  const edicion = await edicionAbierta(client, edicionId)
  if (!edicion.ok) return edicion
  const { rows } = await client.query<{ proveedor_id: string }>('select proveedor_id from liga_ediciones where id = $1', [edicionId])
  return { ok: true, proveedorId: rows[0].proveedor_id }
}

async function nombrePropio(client: PoolClient): Promise<string> {
  const { rows } = await client.query<{ nombre: string }>('select nombre from clubes where id = club_unico_id()')
  return rows[0]?.nombre ?? ''
}

async function nombreEnUso(client: PoolClient, proveedorId: string, nombre: string, excluirId: number | null): Promise<boolean> {
  if (normalizar(nombre) === normalizar(await nombrePropio(client))) return true
  const { rows } = await client.query(
    'select 1 from liga_clubes where proveedor_id = $1 and lower(btrim(nombre)) = lower($2) and ($3::int is null or id <> $3) limit 1',
    [proveedorId, nombre, excluirId]
  )
  return rows.length > 0
}

export async function crearClubLiga(client: PoolClient, edicionId: string, datos: DatosClubLiga, escudoUrl: string | null): Promise<Resultado> {
  const ctx = await contexto(client, edicionId)
  if (!ctx.ok) return ctx
  if (await nombreEnUso(client, ctx.proveedorId, datos.nombre, null)) return { ok: false, error: ERROR_NOMBRE_EN_USO }
  await client.query(
    `insert into liga_clubes (proveedor_id, nombre, escudo_url, contacto_persona, contacto_email, contacto_notas)
     values ($1, $2, $3, $4, $5, $6)`,
    [ctx.proveedorId, datos.nombre, escudoUrl, datos.contactoPersona, datos.contactoEmail, datos.contactoNotas]
  )
  return { ok: true }
}

/** Edita un club externo (el propio se gestiona en Ajustes). Devuelve el escudo anterior si se ha sustituido. */
export async function actualizarClubLiga(
  client: PoolClient,
  edicionId: string,
  clubId: number,
  datos: DatosClubLiga,
  escudoUrl: string | null
): Promise<{ ok: true; escudoAnterior: string | null } | { ok: false; error: string }> {
  const ctx = await contexto(client, edicionId)
  if (!ctx.ok) return ctx
  const { rows } = await client.query<{ nombre: string; escudo_url: string | null }>(
    'select nombre, escudo_url from liga_clubes where id = $1 and proveedor_id = $2 for update',
    [clubId, ctx.proveedorId]
  )
  if (rows.length === 0) return { ok: false, error: ERROR_CLUB }
  if (normalizar(rows[0].nombre) === normalizar(await nombrePropio(client))) {
    return { ok: false, error: 'El club propio se edita en Ajustes › Identidad.' }
  }
  if (await nombreEnUso(client, ctx.proveedorId, datos.nombre, clubId)) return { ok: false, error: ERROR_NOMBRE_EN_USO }
  await client.query(
    `update liga_clubes
        set nombre = $2, escudo_url = coalesce($3, escudo_url),
            contacto_persona = $4, contacto_email = $5, contacto_notas = $6
      where id = $1`,
    [clubId, datos.nombre, escudoUrl, datos.contactoPersona, datos.contactoEmail, datos.contactoNotas]
  )
  // El nombre del club de un equipo externo se guarda también en el participante.
  await client.query('update liga_participantes set club_nombre = $2 where liga_club_id = $1 and equipo_id is null', [clubId, datos.nombre])
  return { ok: true, escudoAnterior: escudoUrl && rows[0].escudo_url !== escudoUrl ? rows[0].escudo_url : null }
}

/** Borra un club externo sin equipos en ninguna edición de la liga. Devuelve su escudo para retirarlo del bucket. */
export async function eliminarClubLiga(
  client: PoolClient,
  edicionId: string,
  clubId: number
): Promise<{ ok: true; escudoUrl: string | null } | { ok: false; error: string }> {
  const ctx = await contexto(client, edicionId)
  if (!ctx.ok) return ctx
  const { rows } = await client.query<{ nombre: string; escudo_url: string | null }>(
    'select nombre, escudo_url from liga_clubes where id = $1 and proveedor_id = $2 for update',
    [clubId, ctx.proveedorId]
  )
  if (rows.length === 0) return { ok: false, error: ERROR_CLUB }
  if (normalizar(rows[0].nombre) === normalizar(await nombrePropio(client))) return { ok: false, error: 'El club propio no se puede borrar.' }
  const { rows: equipos } = await client.query('select 1 from liga_participantes where liga_club_id = $1 limit 1', [clubId])
  if (equipos.length > 0) return { ok: false, error: 'No se puede borrar un club con equipos en la liga. Quita antes sus equipos.' }
  await client.query('delete from liga_clubes where id = $1', [clubId])
  return { ok: true, escudoUrl: rows[0].escudo_url }
}

/** Nombre de un club de la liga de la edición, o `null` si no es suyo. */
export async function nombreClubLiga(client: PoolClient, edicionId: string, clubId: number): Promise<string | null> {
  const { rows } = await client.query<{ nombre: string }>(
    `select lc.nombre from liga_clubes lc join liga_ediciones e on e.proveedor_id = lc.proveedor_id
      where e.id = $1 and lc.id = $2`,
    [edicionId, clubId]
  )
  return rows[0]?.nombre ?? null
}
