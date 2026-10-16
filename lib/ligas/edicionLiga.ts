import type { PoolClient } from 'pg'
import { errorTemporadaCerradaPorId } from '@/lib/db/comprobarTemporadaAbierta'
import { validarCanchasDelClub, type PabellonExterno } from './pabellonesLiga'
import type { ParticipanteExterno } from './participantesLiga'

/**
 * Participantes y pabellones de una edición de liga (feature #829). El
 * permiso (`gestionarDeportivo`) lo comprueba el llamante (Server Actions de
 * app/admin/ligas/actions.ts). Un participante propio es un equipo de la
 * temporada de la edición (nombre y club se leen en vivo); uno externo trae
 * nombre y club. Un pabellón del club se lee en vivo de `pabellones` y
 * `canchas`; uno externo existe solo aquí.
 */

export type CabeceraEdicion = {
  id: string
  ligaId: string
  ligaNombre: string
  temporadaId: string
  temporadaNombre: string
  cerrada: boolean
}

export type ParticipanteLiga = {
  id: string
  nombre: string
  clubNombre: string
  /** Id del club dentro de la liga (`liga_clubes.id`, feature #833): el que el club configura en Temporadas para que `LigaAdapter` le devuelva sus partidos. */
  ligaClubId: number
  /** `equipos.id` del participante propio; `null` en un externo. */
  equipoId: string | null
  propio: boolean
}

export type PabellonLiga = {
  id: string
  nombre: string
  direccion: string | null
  canchas: string[]
  /** `pabellones.id` del pabellón del club; `null` en uno externo. */
  pabellonId: string | null
  delClub: boolean
}

export type EquipoOpcion = { id: string; nombre: string }

export type PabellonClubOpcion = { id: string; nombre: string; canchas: { id: string; nombre: string }[] }

const ERROR_EDICION = 'La edición ya no existe. Recarga la página.'

type Resultado = { ok: true } | { ok: false; error: string }

/** Cabecera de la edición `ligaId` + `temporadaId`, o `null` si no existe. */
export async function obtenerCabeceraEdicion(
  client: PoolClient,
  ligaId: string,
  temporadaId: string
): Promise<CabeceraEdicion | null> {
  const { rows } = await client.query<{
    id: string
    proveedor_id: string
    liga_nombre: string
    temporada_id: string
    temporada_nombre: string
    cerrada: boolean
  }>(
    `select e.id, e.proveedor_id, p.nombre as liga_nombre, e.temporada_id, t.nombre as temporada_nombre, t.cerrada
       from liga_ediciones e
       join proveedores_competicion p on p.id = e.proveedor_id and p.tipo = 'liga'
       join temporadas t on t.id = e.temporada_id
      where e.proveedor_id = $1 and e.temporada_id = $2`,
    [ligaId, temporadaId]
  )
  const fila = rows[0]
  if (!fila) return null
  return {
    id: fila.id,
    ligaId: fila.proveedor_id,
    ligaNombre: fila.liga_nombre,
    temporadaId: fila.temporada_id,
    temporadaNombre: fila.temporada_nombre,
    cerrada: fila.cerrada,
  }
}

/** Temporada de una edición abierta, o el error que devolver (inexistente o cerrada). */
export async function edicionAbierta(client: PoolClient, edicionId: string): Promise<{ ok: true; temporadaId: string } | { ok: false; error: string }> {
  const { rows } = await client.query<{ temporada_id: string }>('select temporada_id from liga_ediciones where id = $1 for update', [edicionId])
  if (rows.length === 0) return { ok: false, error: ERROR_EDICION }
  const errorTemporada = await errorTemporadaCerradaPorId(client, rows[0].temporada_id)
  if (errorTemporada) return { ok: false, error: errorTemporada }
  return { ok: true, temporadaId: rows[0].temporada_id }
}

// ───────────────────────────── Participantes ─────────────────────────────

/** Propios primero y luego externos, cada grupo por nombre. */
export async function obtenerParticipantes(client: PoolClient, edicionId: string): Promise<ParticipanteLiga[]> {
  const { rows } = await client.query<{ id: string; equipo_id: string | null; nombre: string; club_nombre: string; liga_club_id: number }>(
    `select pa.id, pa.equipo_id, pa.liga_club_id,
            coalesce(eq.nombre, pa.nombre) as nombre,
            coalesce(c.nombre, pa.club_nombre) as club_nombre
       from liga_participantes pa
       left join equipos eq on eq.id = pa.equipo_id
       left join clubes c on c.id = pa.club_id and pa.equipo_id is not null
      where pa.edicion_id = $1
      order by (pa.equipo_id is null), lower(coalesce(eq.nombre, pa.nombre))`,
    [edicionId]
  )
  return rows.map((fila) => ({
    id: fila.id,
    nombre: fila.nombre,
    clubNombre: fila.club_nombre,
    ligaClubId: fila.liga_club_id,
    equipoId: fila.equipo_id,
    propio: fila.equipo_id !== null,
  }))
}

/** Equipos de la temporada de la edición que aún no participan en ella. */
export async function obtenerEquiposDisponibles(client: PoolClient, edicionId: string): Promise<EquipoOpcion[]> {
  const { rows } = await client.query<EquipoOpcion>(
    `select eq.id, eq.nombre
       from equipos eq
       join liga_ediciones e on e.temporada_id = eq.temporada_id
      where e.id = $1
        and not exists (select 1 from liga_participantes pa where pa.edicion_id = e.id and pa.equipo_id = eq.id)
      order by lower(eq.nombre)`,
    [edicionId]
  )
  return rows
}

/** Dos nombres iguales (sin distinguir mayúsculas) no pueden convivir en una edición, sean propios o externos. */
async function nombreParticipanteEnUso(client: PoolClient, edicionId: string, nombre: string): Promise<boolean> {
  const { rows } = await client.query(
    `select 1
       from liga_participantes pa
       left join equipos eq on eq.id = pa.equipo_id
      where pa.edicion_id = $1 and lower(coalesce(eq.nombre, pa.nombre)) = lower($2)
      limit 1`,
    [edicionId, nombre]
  )
  return rows.length > 0
}

/**
 * Id del club dentro de la liga (feature #833): lo busca por nombre (sin
 * distinguir mayúsculas) entre los clubes de la liga de la edición y, si no
 * existe, lo crea. Es el id que el club configura para consultar sus partidos.
 */
export async function clubDeLiga(client: PoolClient, edicionId: string, nombre: string): Promise<number> {
  const { rows } = await client.query<{ id: number }>(
    `insert into liga_clubes (proveedor_id, nombre)
     select proveedor_id, btrim($2) from liga_ediciones where id = $1
     on conflict (proveedor_id, lower(btrim(nombre))) do update set nombre = liga_clubes.nombre
     returning id`,
    [edicionId, nombre]
  )
  return rows[0].id
}

export async function anadirParticipantePropio(client: PoolClient, edicionId: string, equipoId: string): Promise<Resultado> {
  const edicion = await edicionAbierta(client, edicionId)
  if (!edicion.ok) return edicion
  const { rows } = await client.query<{ nombre: string }>('select nombre from equipos where id = $1 and temporada_id = $2', [equipoId, edicion.temporadaId])
  if (rows.length === 0) return { ok: false, error: 'Solo pueden participar equipos de la temporada de la edición.' }
  if (await nombreParticipanteEnUso(client, edicionId, rows[0].nombre)) {
    return { ok: false, error: 'Ya participa un equipo con ese nombre.' }
  }
  const { rows: clubRows } = await client.query<{ nombre: string }>('select nombre from clubes where id = club_unico_id()')
  const ligaClubId = await clubDeLiga(client, edicionId, clubRows[0].nombre)
  const { rowCount } = await client.query(
    'insert into liga_participantes (edicion_id, equipo_id, liga_club_id) values ($1, $2, $3) on conflict do nothing',
    [edicionId, equipoId, ligaClubId]
  )
  return rowCount === 0 ? { ok: false, error: 'Ese equipo ya participa en la liga.' } : { ok: true }
}

export async function anadirParticipanteExterno(client: PoolClient, edicionId: string, participante: ParticipanteExterno): Promise<Resultado> {
  const edicion = await edicionAbierta(client, edicionId)
  if (!edicion.ok) return edicion
  if (await nombreParticipanteEnUso(client, edicionId, participante.nombre)) {
    return { ok: false, error: 'Ya participa un equipo con ese nombre.' }
  }
  const ligaClubId = await clubDeLiga(client, edicionId, participante.clubNombre)
  await client.query('insert into liga_participantes (edicion_id, nombre, club_nombre, liga_club_id) values ($1, $2, $3, $4)', [
    edicionId,
    participante.nombre,
    participante.clubNombre,
    ligaClubId,
  ])
  return { ok: true }
}

/** Cambia nombre y club de un participante externo; un equipo propio se gestiona en Equipos. */
export async function actualizarParticipanteExterno(client: PoolClient, participanteId: string, participante: ParticipanteExterno): Promise<Resultado> {
  const { rows } = await client.query<{ edicion_id: string; equipo_id: string | null }>(
    'select edicion_id, equipo_id from liga_participantes where id = $1',
    [participanteId]
  )
  if (rows.length === 0) return { ok: false, error: 'El participante ya no existe. Recarga la página.' }
  if (rows[0].equipo_id !== null) return { ok: false, error: 'Un equipo propio se edita en Equipos.' }
  const edicion = await edicionAbierta(client, rows[0].edicion_id)
  if (!edicion.ok) return edicion
  const { rows: otros } = await client.query(
    `select 1
       from liga_participantes pa
       left join equipos eq on eq.id = pa.equipo_id
      where pa.edicion_id = $1 and pa.id <> $2 and lower(coalesce(eq.nombre, pa.nombre)) = lower($3)
      limit 1`,
    [rows[0].edicion_id, participanteId, participante.nombre]
  )
  if (otros.length > 0) return { ok: false, error: 'Ya participa un equipo con ese nombre.' }
  const ligaClubId = await clubDeLiga(client, rows[0].edicion_id, participante.clubNombre)
  await client.query('update liga_participantes set nombre = $2, club_nombre = $3, liga_club_id = $4 where id = $1', [
    participanteId,
    participante.nombre,
    participante.clubNombre,
    ligaClubId,
  ])
  return { ok: true }
}

/**
 * ¿Tiene el participante partidos en la liga (de cualquier estado)? Desde la
 * #830, los de sus jornadas; `quitarParticipante` lo respeta.
 */
export async function participanteTienePartidos(client: PoolClient, participanteId: string): Promise<boolean> {
  const { rows } = await client.query(
    'select 1 from liga_partidos where local_id = $1 or visitante_id = $1 limit 1',
    [participanteId]
  )
  return rows.length > 0
}

export async function quitarParticipante(client: PoolClient, participanteId: string): Promise<Resultado> {
  const { rows } = await client.query<{ edicion_id: string }>('select edicion_id from liga_participantes where id = $1', [participanteId])
  if (rows.length === 0) return { ok: false, error: 'El participante ya no existe. Recarga la página.' }
  const edicion = await edicionAbierta(client, rows[0].edicion_id)
  if (!edicion.ok) return edicion
  if (await participanteTienePartidos(client, participanteId)) {
    return { ok: false, error: 'No se puede quitar un participante que ya tiene partidos.' }
  }
  await client.query('delete from liga_participantes where id = $1', [participanteId])
  return { ok: true }
}

// ────────────────────────────── Pabellones ──────────────────────────────

export async function obtenerPabellonesLiga(client: PoolClient, edicionId: string): Promise<PabellonLiga[]> {
  const { rows } = await client.query<{
    id: string
    pabellon_id: string | null
    nombre: string
    direccion: string | null
    cancha_1: string | null
    cancha_2: string | null
  }>(
    `select lp.id, lp.pabellon_id,
            coalesce(p.nombre, lp.nombre) as nombre,
            coalesce(p.direccion, lp.direccion) as direccion,
            coalesce(c1.nombre, lp.cancha_1_nombre) as cancha_1,
            coalesce(c2.nombre, lp.cancha_2_nombre) as cancha_2
       from liga_pabellones lp
       left join pabellones p on p.id = lp.pabellon_id
       left join canchas c1 on c1.id = lp.cancha_1_id
       left join canchas c2 on c2.id = lp.cancha_2_id
      where lp.edicion_id = $1
      order by (lp.pabellon_id is null), lower(coalesce(p.nombre, lp.nombre))`,
    [edicionId]
  )
  return rows.map((fila) => ({
    id: fila.id,
    nombre: fila.nombre,
    direccion: fila.direccion,
    canchas: [fila.cancha_1, fila.cancha_2].filter((c): c is string => c !== null),
    pabellonId: fila.pabellon_id,
    delClub: fila.pabellon_id !== null,
  }))
}

/** Pabellones del club con sus canchas, para elegir uno (consulta de `pabellones`, nunca escribe en ellos). */
export async function obtenerPabellonesDelClub(client: PoolClient): Promise<PabellonClubOpcion[]> {
  const { rows } = await client.query<{ id: string; nombre: string; canchas: { id: string; nombre: string }[] }>(
    `select p.id, p.nombre,
            coalesce(json_agg(json_build_object('id', c.id, 'nombre', c.nombre) order by c.nombre) filter (where c.id is not null), '[]') as canchas
       from pabellones p
       left join canchas c on c.pabellon_id = p.id
      group by p.id, p.nombre
      order by lower(p.nombre)`
  )
  return rows
}

export async function anadirPabellonDelClub(
  client: PoolClient,
  edicionId: string,
  pabellonId: string,
  cancha1Id: unknown,
  cancha2Id: unknown
): Promise<Resultado> {
  const edicion = await edicionAbierta(client, edicionId)
  if (!edicion.ok) return edicion
  const canchas = validarCanchasDelClub(cancha1Id, cancha2Id)
  if (!canchas.ok) return canchas
  const { rows: reales } = await client.query<{ id: string }>('select id from canchas where pabellon_id = $1', [pabellonId])
  const ids = new Set(reales.map((c) => c.id))
  if (ids.size === 0 && !(await existePabellon(client, pabellonId))) return { ok: false, error: 'El pabellón ya no existe. Recarga la página.' }
  if (!ids.has(canchas.cancha1Id) || (canchas.cancha2Id !== null && !ids.has(canchas.cancha2Id))) {
    return { ok: false, error: 'Las canchas deben ser del pabellón elegido.' }
  }
  const { rowCount } = await client.query(
    `insert into liga_pabellones (edicion_id, pabellon_id, cancha_1_id, cancha_2_id)
     values ($1, $2, $3, $4) on conflict do nothing`,
    [edicionId, pabellonId, canchas.cancha1Id, canchas.cancha2Id]
  )
  return rowCount === 0 ? { ok: false, error: 'Ese pabellón ya está en la liga.' } : { ok: true }
}

async function existePabellon(client: PoolClient, pabellonId: string): Promise<boolean> {
  const { rows } = await client.query('select 1 from pabellones where id = $1', [pabellonId])
  return rows.length > 0
}

export async function anadirPabellonExterno(client: PoolClient, edicionId: string, pabellon: PabellonExterno): Promise<Resultado> {
  const edicion = await edicionAbierta(client, edicionId)
  if (!edicion.ok) return edicion
  const { rowCount } = await client.query(
    `insert into liga_pabellones (edicion_id, nombre, direccion, cancha_1_nombre, cancha_2_nombre)
     values ($1, $2, $3, $4, $5) on conflict do nothing`,
    [edicionId, pabellon.nombre, pabellon.direccion, pabellon.cancha1Nombre, pabellon.cancha2Nombre]
  )
  return rowCount === 0 ? { ok: false, error: 'Ya hay un pabellón de la liga con ese nombre.' } : { ok: true }
}

/** Cambia un pabellón externo; uno del club se gestiona en Administración › Pabellones. */
export async function actualizarPabellonExterno(client: PoolClient, pabellonLigaId: string, pabellon: PabellonExterno): Promise<Resultado> {
  const { rows } = await client.query<{ edicion_id: string; pabellon_id: string | null }>(
    'select edicion_id, pabellon_id from liga_pabellones where id = $1',
    [pabellonLigaId]
  )
  if (rows.length === 0) return { ok: false, error: 'El pabellón ya no existe. Recarga la página.' }
  if (rows[0].pabellon_id !== null) return { ok: false, error: 'Un pabellón del club se edita en Pabellones.' }
  const edicion = await edicionAbierta(client, rows[0].edicion_id)
  if (!edicion.ok) return edicion
  try {
    await client.query('update liga_pabellones set nombre = $2, direccion = $3, cancha_1_nombre = $4, cancha_2_nombre = $5 where id = $1', [
      pabellonLigaId,
      pabellon.nombre,
      pabellon.direccion,
      pabellon.cancha1Nombre,
      pabellon.cancha2Nombre,
    ])
  } catch (error) {
    if ((error as { code?: string }).code === '23505') return { ok: false, error: 'Ya hay un pabellón de la liga con ese nombre.' }
    throw error
  }
  return { ok: true }
}

/** Quita un pabellón de la liga, salvo que alguna jornada (#830) se juegue en él. */
export async function quitarPabellonLiga(client: PoolClient, pabellonLigaId: string): Promise<Resultado> {
  const { rows } = await client.query<{ edicion_id: string }>('select edicion_id from liga_pabellones where id = $1', [pabellonLigaId])
  if (rows.length === 0) return { ok: false, error: 'El pabellón ya no existe. Recarga la página.' }
  const edicion = await edicionAbierta(client, rows[0].edicion_id)
  if (!edicion.ok) return edicion
  const { rows: jornadas } = await client.query('select 1 from liga_jornadas where liga_pabellon_id = $1 limit 1', [pabellonLigaId])
  if (jornadas.length > 0) return { ok: false, error: 'No se puede quitar un pabellón en el que hay jornadas.' }
  await client.query('delete from liga_pabellones where id = $1', [pabellonLigaId])
  return { ok: true }
}
