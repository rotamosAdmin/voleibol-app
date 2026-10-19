import type { PoolClient } from 'pg'
import { edicionAbierta } from './edicionLiga'
import { nivelDe, type NivelAsignacion } from './arbitrosLiga'

/**
 * Asignaciones de árbitros de una liga (feature #875, épica #871): lecturas y
 * escrituras. El permiso (`gestionarDeportivo`) lo comprueba el llamante
 * (Server Actions de app/admin/ligas/arbitrosActions.ts). La lógica de qué
 * cubre cada asignación está en `arbitrosLiga.ts`.
 */

type Resultado = { ok: true } | { ok: false; error: string }

/**
 * Condición SQL: el usuario de la sesión (`app_current_user_id()`) tiene una
 * asignación que cubre el partido `lpa` (liga_partidos): su edición completa,
 * su jornada o ese partido. Para filtrar lo que ve y anota un árbitro.
 */
export const SQL_PARTIDO_ASIGNADO_AL_USUARIO = `exists (
    select 1
      from liga_arbitros_asignaciones asg
      join usuarios usr on usr.persona_id = asg.persona_id
     where usr.id = app_current_user_id()
       and asg.edicion_id = lpa.edicion_id
       and ((asg.jornada_id is null and asg.partido_id is null) or asg.jornada_id = lpa.jornada_id or asg.partido_id = lpa.id)
  )`

/** ¿Cubre alguna asignación del usuario de la sesión este partido? */
export async function usuarioArbitraPartido(client: PoolClient, partidoId: string): Promise<boolean> {
  const { rows } = await client.query(`select 1 from liga_partidos lpa where lpa.id = $1 and ${SQL_PARTIDO_ASIGNADO_AL_USUARIO}`, [partidoId])
  return rows.length > 0
}

export type ArbitroOpcion = { personaId: string; nombre: string }

/** Árbitros dados de alta y sin baja, por nombre. */
export async function obtenerArbitros(client: PoolClient): Promise<ArbitroOpcion[]> {
  const { rows } = await client.query<{ id: string; nombre: string }>(
    `select p.id, p.nombre
       from personas p
       join persona_roles pr on pr.persona_id = p.id and pr.rol = 'arbitro'
      where p.fecha_baja is null
      order by p.nombre`
  )
  return rows.map((r) => ({ personaId: r.id, nombre: r.nombre }))
}

/** Asignación de una edición con el nombre del árbitro (para Jornadas). */
export type AsignacionEdicion = {
  id: string
  personaId: string
  nombre: string
  nivel: NivelAsignacion
  jornadaId: string | null
  partidoId: string | null
}

export async function obtenerAsignacionesEdicion(client: PoolClient, edicionId: string): Promise<AsignacionEdicion[]> {
  const { rows } = await client.query<{ id: string; persona_id: string; nombre: string; jornada_id: string | null; partido_id: string | null }>(
    `select a.id, a.persona_id, p.nombre, a.jornada_id, a.partido_id
       from liga_arbitros_asignaciones a
       join personas p on p.id = a.persona_id
      where a.edicion_id = $1
      order by p.nombre`,
    [edicionId]
  )
  return rows.map((r) => ({
    id: r.id,
    personaId: r.persona_id,
    nombre: r.nombre,
    nivel: nivelDe({ jornadaId: r.jornada_id, partidoId: r.partido_id }),
    jornadaId: r.jornada_id,
    partidoId: r.partido_id,
  }))
}

/** Asignación de un árbitro con lo que cubre, para su ficha. */
export type AsignacionDeArbitro = {
  id: string
  nivel: NivelAsignacion
  ligaNombre: string
  temporadaNombre: string
  /** Temporada cerrada: solo consulta. */
  cerrada: boolean
  jornadaNumero: number | null
  /** Solo en un partido. */
  partido: { local: string; visitante: string; fechaHora: string } | null
}

export async function obtenerAsignacionesDeArbitro(client: PoolClient, personaId: string): Promise<AsignacionDeArbitro[]> {
  const { rows } = await client.query<{
    id: string
    jornada_id: string | null
    partido_id: string | null
    liga_nombre: string
    temporada_nombre: string
    cerrada: boolean
    jornada_numero: number | null
    fecha_hora: Date | string | null
    local_nombre: string | null
    visitante_nombre: string | null
  }>(
    `select a.id, a.jornada_id, a.partido_id, pr.nombre as liga_nombre, t.nombre as temporada_nombre, t.cerrada,
            j.numero as jornada_numero, lpa.fecha_hora,
            coalesce(el.nombre, pl.nombre) as local_nombre, coalesce(ev.nombre, pv.nombre) as visitante_nombre
       from liga_arbitros_asignaciones a
       join liga_ediciones e on e.id = a.edicion_id
       join proveedores_competicion pr on pr.id = e.proveedor_id
       join temporadas t on t.id = e.temporada_id
       left join liga_partidos lpa on lpa.id = a.partido_id
       left join liga_jornadas j on j.id = coalesce(a.jornada_id, lpa.jornada_id)
       left join liga_participantes pl on pl.id = lpa.local_id
       left join equipos el on el.id = pl.equipo_id
       left join liga_participantes pv on pv.id = lpa.visitante_id
       left join equipos ev on ev.id = pv.equipo_id
      where a.persona_id = $1
      order by t.cerrada, pr.nombre, j.numero nulls first, lpa.fecha_hora nulls first`,
    [personaId]
  )
  return rows.map((r) => ({
    id: r.id,
    nivel: nivelDe({ jornadaId: r.jornada_id, partidoId: r.partido_id }),
    ligaNombre: r.liga_nombre,
    temporadaNombre: r.temporada_nombre,
    cerrada: r.cerrada,
    jornadaNumero: r.jornada_numero,
    partido:
      r.partido_id !== null && r.fecha_hora !== null
        ? { local: r.local_nombre ?? '', visitante: r.visitante_nombre ?? '', fechaHora: new Date(r.fecha_hora).toISOString() }
        : null,
  }))
}

/** Edición de una temporada abierta con sus jornadas y los partidos que aún se pueden arbitrar. */
export type EdicionAsignable = {
  id: string
  ligaNombre: string
  temporadaNombre: string
  jornadas: {
    id: string
    numero: number
    fecha: string
    partidos: { id: string; local: string; visitante: string; fechaHora: string }[]
  }[]
}

/** Qué se puede asignar a un árbitro: ediciones de temporadas abiertas, sus jornadas y sus partidos pendientes o en curso. */
export async function obtenerEdicionesAsignables(client: PoolClient): Promise<EdicionAsignable[]> {
  const { rows: ediciones } = await client.query<{ id: string; liga_nombre: string; temporada_nombre: string }>(
    `select e.id, pr.nombre as liga_nombre, t.nombre as temporada_nombre
       from liga_ediciones e
       join proveedores_competicion pr on pr.id = e.proveedor_id
       join temporadas t on t.id = e.temporada_id
      where not t.cerrada
      order by pr.nombre, t.fecha_inicio desc`
  )
  if (ediciones.length === 0) return []
  const ids = ediciones.map((e) => e.id)
  const { rows: jornadas } = await client.query<{ id: string; edicion_id: string; numero: number; fecha: string }>(
    `select id, edicion_id, numero, to_char(fecha, 'YYYY-MM-DD') as fecha
       from liga_jornadas where edicion_id = any($1::uuid[]) order by edicion_id, numero`,
    [ids]
  )
  const { rows: partidos } = await client.query<{
    id: string
    jornada_id: string
    fecha_hora: Date | string
    local_nombre: string
    visitante_nombre: string
  }>(
    `select lpa.id, lpa.jornada_id, lpa.fecha_hora,
            coalesce(el.nombre, pl.nombre) as local_nombre, coalesce(ev.nombre, pv.nombre) as visitante_nombre
       from liga_partidos lpa
       join liga_participantes pl on pl.id = lpa.local_id
       left join equipos el on el.id = pl.equipo_id
       join liga_participantes pv on pv.id = lpa.visitante_id
       left join equipos ev on ev.id = pv.equipo_id
      where lpa.edicion_id = any($1::uuid[]) and lpa.estado in ('pendiente', 'en_curso')
      order by lpa.fecha_hora, lpa.cancha`,
    [ids]
  )
  return ediciones.map((e) => ({
    id: e.id,
    ligaNombre: e.liga_nombre,
    temporadaNombre: e.temporada_nombre,
    jornadas: jornadas
      .filter((j) => j.edicion_id === e.id)
      .map((j) => ({
        id: j.id,
        numero: j.numero,
        fecha: j.fecha,
        partidos: partidos
          .filter((p) => p.jornada_id === j.id)
          .map((p) => ({ id: p.id, local: p.local_nombre, visitante: p.visitante_nombre, fechaHora: new Date(p.fecha_hora).toISOString() })),
      })),
  }))
}

type Objetivo = { edicionId: string; jornadaId: string | null; partidoId: string | null }

/** Qué se asigna (edición, jornada o partido) y a qué edición pertenece, o `null` si ya no existe. */
async function resolverObjetivo(client: PoolClient, nivel: NivelAsignacion, id: string): Promise<Objetivo | null> {
  if (nivel === 'edicion') {
    const { rows } = await client.query('select 1 from liga_ediciones where id = $1', [id])
    return rows.length > 0 ? { edicionId: id, jornadaId: null, partidoId: null } : null
  }
  const tabla = nivel === 'jornada' ? 'liga_jornadas' : 'liga_partidos'
  const { rows } = await client.query<{ edicion_id: string }>(`select edicion_id from ${tabla} where id = $1`, [id])
  if (rows.length === 0) return null
  return nivel === 'jornada'
    ? { edicionId: rows[0].edicion_id, jornadaId: id, partidoId: null }
    : { edicionId: rows[0].edicion_id, jornadaId: null, partidoId: id }
}

const ERROR_OBJETIVO = 'Lo que quieres asignar ya no existe. Recarga la página.'
const ERROR_PERSONA = 'Solo se pueden asignar árbitros.'

/** Todas las personas son árbitros (rol `arbitro`) y están dadas de alta. */
async function sonArbitros(client: PoolClient, personaIds: readonly string[]): Promise<boolean> {
  if (personaIds.length === 0) return true
  const { rows } = await client.query<{ total: string }>(
    `select count(distinct p.id) as total
       from personas p join persona_roles pr on pr.persona_id = p.id and pr.rol = 'arbitro'
      where p.id = any($1::uuid[]) and p.fecha_baja is null`,
    [personaIds]
  )
  return Number(rows[0].total) === personaIds.length
}

const CONDICION_OBJETIVO: Record<NivelAsignacion, string> = {
  edicion: 'jornada_id is null and partido_id is null',
  jornada: 'jornada_id = $3',
  partido: 'partido_id = $3',
}

/**
 * Deja como árbitros de un objetivo (edición, jornada o partido) exactamente
 * a `personaIds`: quita las asignaciones directas que sobran y añade las que
 * faltan. Las de otros niveles (p. ej. la de la edición completa) no se tocan.
 */
export async function guardarArbitrosDelObjetivo(
  client: PoolClient,
  nivel: NivelAsignacion,
  objetivoId: string,
  personaIds: readonly string[]
): Promise<Resultado> {
  const objetivo = await resolverObjetivo(client, nivel, objetivoId)
  if (!objetivo) return { ok: false, error: ERROR_OBJETIVO }
  const abierta = await edicionAbierta(client, objetivo.edicionId)
  if (!abierta.ok) return abierta
  if (!(await sonArbitros(client, personaIds))) return { ok: false, error: ERROR_PERSONA }

  const parametros: unknown[] = [objetivo.edicionId, personaIds]
  if (nivel !== 'edicion') parametros.push(objetivoId)
  await client.query(
    `delete from liga_arbitros_asignaciones
      where edicion_id = $1 and not (persona_id = any($2::uuid[])) and ${CONDICION_OBJETIVO[nivel]}`,
    parametros
  )
  for (const personaId of personaIds) await insertarAsignacion(client, personaId, objetivo)
  return { ok: true }
}

/** Añade a un árbitro a varios objetivos del mismo nivel (desde su ficha); los que ya tenía se ignoran. */
export async function anadirArbitroAObjetivos(
  client: PoolClient,
  personaId: string,
  nivel: NivelAsignacion,
  objetivoIds: readonly string[]
): Promise<Resultado> {
  if (!(await sonArbitros(client, [personaId]))) return { ok: false, error: ERROR_PERSONA }
  for (const objetivoId of objetivoIds) {
    const objetivo = await resolverObjetivo(client, nivel, objetivoId)
    if (!objetivo) return { ok: false, error: ERROR_OBJETIVO }
    const abierta = await edicionAbierta(client, objetivo.edicionId)
    if (!abierta.ok) return abierta
    await insertarAsignacion(client, personaId, objetivo)
  }
  return { ok: true }
}

async function insertarAsignacion(client: PoolClient, personaId: string, objetivo: Objetivo): Promise<void> {
  await client.query(
    `insert into liga_arbitros_asignaciones (persona_id, edicion_id, jornada_id, partido_id)
     values ($1, $2, $3, $4) on conflict do nothing`,
    [personaId, objetivo.edicionId, objetivo.jornadaId, objetivo.partidoId]
  )
}

/** Quita una asignación (de una temporada abierta). */
export async function quitarAsignacion(client: PoolClient, asignacionId: string): Promise<Resultado> {
  const { rows } = await client.query<{ edicion_id: string }>('select edicion_id from liga_arbitros_asignaciones where id = $1', [asignacionId])
  if (rows.length === 0) return { ok: false, error: 'La asignación ya no existe. Recarga la página.' }
  const abierta = await edicionAbierta(client, rows[0].edicion_id)
  if (!abierta.ok) return abierta
  await client.query('delete from liga_arbitros_asignaciones where id = $1', [asignacionId])
  return { ok: true }
}
