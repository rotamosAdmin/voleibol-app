import type { PoolClient } from 'pg'
import { nombreAgregadoFamilia } from '@/lib/familia/nombreFamilia'

/*
 * Lecturas de las fichas de Admin › Personas (deportista, entrenador,
 * árbitro y familia). Cada ficha compone las suyas en su `page.tsx`.
 */

/** Datos de la persona y de su cuenta comunes a las fichas con DNI. */
type FilaPersonaFicha = {
  persona_id: string
  nombre: string
  nombre_pila: string
  primer_apellido: string
  segundo_apellido: string | null
  telefono: string | null
  dni: string | null
  email_contacto: string | null
  direccion: string | null
  fecha_baja: string | null
  email: string | null
  username: string | null
  activo: boolean
  ultimo_login_en: string | null
}

/** `usuario_id` es null si no tiene cuenta (feature #579: menor de 14). */
export type FilaFichaDeportista = FilaPersonaFicha & {
  usuario_id: string | null
  fecha_nacimiento: string | null
  fecha_nacimiento_solo_anio: boolean
  mayor_de_14_sin_fecha: boolean
}

export type FilaFichaEntrenador = FilaPersonaFicha & { id: string; incidencias: number }

export type FilaFichaArbitro = FilaPersonaFicha & { id: string }

export type FilaAltaActivaDeportista = {
  equipo_deportista_id: string
  dorsal_camiseta: number | null
  fecha_alta: string
  equipo_id: string
  equipo_nombre: string
  categoria: string | null
  temporada_id: string
  temporada_nombre: string
  de_temporada_activa: boolean
}

export type FilaHistorialEquipoDeportista = {
  equipo_deportista_id: string
  dorsal_camiseta: number | null
  fecha_alta: string
  equipo_nombre: string
  categoria: string | null
  temporada_nombre: string
}

export type TutorDeDeportista = { nombre: string; telefono: string | null; email: string | null }

export type PersonaNombrada = { persona_id: string; nombre: string }

/** Una familia de la que la persona es tutora (bugfix #1073); `hijos[].id` es `personas.id`. */
export type FamiliaTutorada = { familiaId: string; nombre: string; hijos: { id: string; nombre: string }[] }

export type EquipoOpcion = { id: string; nombre: string; categoria: string | null }

export type EquipoDeEntrenador = { id: string; nombre: string; temporada_id: string }

export type FilaReasignacionEntrenador = {
  id: string
  fecha_hora: string
  equipo_nombre: string | null
  es_partido: boolean
  anterior_nombre: string | null
  nuevo_nombre: string | null
}

export type FilaFamilia = { id: string; activo: boolean; observaciones: string | null }

export type FilaTutorFamilia = {
  persona_id: string
  usuario_id: string
  nombre: string
  primer_apellido: string
  telefono: string | null
  email: string | null
  username: string | null
  es_contacto_principal: boolean
  activo: boolean
  ultimo_login_en: string | null
  es_deportista: boolean
  fecha_baja: string | null
}

export type EquipoDelClub = { id: string; nombre: string; temporada_nombre: string }

/**
 * Fecha de la última invitación enviada a una cuenta, o null si no hay ninguna (o no hay cuenta).
 * `tokens_credencial` es solo del camino de sistema (techdebt #892): la lee
 * fecha_ultima_invitacion(), que exige gestionar personas y que la cuenta sea del club.
 */
export async function fechaUltimaInvitacion(client: PoolClient, usuarioId: string | null): Promise<string | null> {
  const { rows } = await client.query<{ creado_en: string | null }>(
    'select fecha_ultima_invitacion($1) as creado_en',
    [usuarioId]
  )
  return rows[0]?.creado_en ?? null
}

// --- Deportista ------------------------------------------------------------

export async function obtenerDeportistaFicha(client: PoolClient, personaId: string): Promise<FilaFichaDeportista | null> {
  const { rows } = await client.query<FilaFichaDeportista>(
    `select p.id as persona_id, u.id as usuario_id, p.nombre, p.nombre_pila, p.primer_apellido, p.segundo_apellido, p.telefono, dfp.dni, p.email as email_contacto,
            p.direccion, p.fecha_nacimiento, p.fecha_nacimiento_solo_anio, p.mayor_de_14_sin_fecha, p.fecha_baja,
            u.email, u.username, coalesce(u.activo, true) as activo, u.ultimo_login_en
       from personas_completas p
       join persona_roles pr on pr.persona_id = p.id and pr.rol = 'deportista'
       left join usuarios_completos u on u.persona_id = p.id
       left join datos_federativos_persona dfp on dfp.persona_id = p.id
      where p.id = $1`,
    [personaId]
  )
  return rows[0] ?? null
}

/** Altas sin baja del deportista, la más reciente primero. */
export async function obtenerAltasActivasDeportista(client: PoolClient, personaId: string): Promise<FilaAltaActivaDeportista[]> {
  const { rows } = await client.query<FilaAltaActivaDeportista>(
    `select ej.id as equipo_deportista_id, ej.dorsal_camiseta, ej.fecha_alta,
            e.id as equipo_id, e.nombre as equipo_nombre, e.categoria, e.temporada_id,
            t.nombre as temporada_nombre, e.temporada_id = temporada_activa_id() as de_temporada_activa
       from equipo_deportistas ej
       join equipos e on e.id = ej.equipo_id
       join temporadas t on t.id = e.temporada_id
      where ej.persona_id = $1 and ej.fecha_baja is null
      order by ej.fecha_alta desc, ej.created_at desc`,
    [personaId]
  )
  return rows
}

/** Todas las altas del deportista, con baja o sin ella. */
export async function obtenerHistorialEquiposDeportista(client: PoolClient, personaId: string): Promise<FilaHistorialEquipoDeportista[]> {
  const { rows } = await client.query<FilaHistorialEquipoDeportista>(
    `select ej.id as equipo_deportista_id, ej.dorsal_camiseta, ej.fecha_alta,
            e.nombre as equipo_nombre, e.categoria, t.nombre as temporada_nombre
       from equipo_deportistas ej
       join equipos e on e.id = ej.equipo_id
       join temporadas t on t.id = e.temporada_id
      where ej.persona_id = $1
      order by ej.fecha_alta desc, ej.created_at desc`,
    [personaId]
  )
  return rows
}

/** Una vez cada tutor, aunque un alta duplicada lo deje en dos familias con el mismo deportista (#1076). */
export async function obtenerTutoresDeDeportista(client: PoolClient, personaId: string): Promise<TutorDeDeportista[]> {
  const { rows } = await client.query<TutorDeDeportista>(
    `select distinct p2.nombre, p2.telefono, p2.email
       from familiares_deportista fj
       join familia_tutores ft on ft.familia_id = fj.familia_id
       join personas_completas p2 on p2.id = ft.persona_id
      where fj.persona_deportista_id = $1
      order by p2.nombre`,
    [personaId]
  )
  return rows
}

/** Los otros deportistas de sus familias. */
export async function obtenerHermanosDeportista(client: PoolClient, personaId: string): Promise<PersonaNombrada[]> {
  const { rows } = await client.query<PersonaNombrada>(
    `select distinct p2.id as persona_id, p2.nombre
       from familiares_deportista fj1
       join familiares_deportista fj2 on fj2.familia_id = fj1.familia_id and fj2.persona_deportista_id <> fj1.persona_deportista_id
       join personas p2 on p2.id = fj2.persona_deportista_id
      where fj1.persona_deportista_id = $1
      order by p2.nombre`,
    [personaId]
  )
  return rows
}

/**
 * Las familias de las que la persona es tutora (bugfix #1073), con su nombre
 * agregado y sus hijos: la otra cara de `obtenerTutoresDeDeportista`, que solo
 * la ve como hija. La usan las fichas de deportista, entrenador y árbitro.
 */
export async function obtenerFamiliasTutoradas(client: PoolClient, personaId: string): Promise<FamiliaTutorada[]> {
  const { rows } = await client.query<{ familia_id: string; apellidos_tutores: string[]; hijos: { id: string; nombre: string }[] }>(
    `select ft.familia_id,
            coalesce((
              select array_agg(pt.primer_apellido order by ft2.es_contacto_principal desc, pt.nombre)
                from familia_tutores ft2
                join personas pt on pt.id = ft2.persona_id
               where ft2.familia_id = ft.familia_id
            ), '{}') as apellidos_tutores,
            coalesce((
              select json_agg(json_build_object('id', ph.id, 'nombre', ph.nombre) order by ph.nombre)
                from familiares_deportista fd
                join personas ph on ph.id = fd.persona_deportista_id
               where fd.familia_id = ft.familia_id
            ), '[]') as hijos
       from familia_tutores ft
      where ft.persona_id = $1
      order by ft.created_at`,
    [personaId]
  )
  return rows.map((r) => ({ familiaId: r.familia_id, nombre: nombreAgregadoFamilia(r.apellidos_tutores), hijos: r.hijos }))
}

/** Equipos de la temporada activa, si no está cerrada (la que se gestiona desde la ficha). */
export async function obtenerEquiposTemporadaActivaAbierta(client: PoolClient): Promise<EquipoOpcion[]> {
  const { rows } = await client.query<EquipoOpcion>(
    `select e.id, e.nombre, e.categoria
       from equipos e
       join temporadas t on t.id = e.temporada_id
      where e.temporada_id = temporada_activa_id() and not t.cerrada
      order by e.nombre`
  )
  return rows
}

// --- Entrenador ------------------------------------------------------------

/** `usuarioId` es el de la cuenta del entrenador. */
export async function obtenerEntrenadorFicha(client: PoolClient, usuarioId: string): Promise<FilaFichaEntrenador | null> {
  const { rows } = await client.query<FilaFichaEntrenador>(
    `select u.id, p.id as persona_id, p.nombre, p.nombre_pila, p.primer_apellido, p.segundo_apellido, p.telefono, dfp.dni, p.email as email_contacto, p.direccion,
            u.email, u.username, u.activo, u.ultimo_login_en, p.fecha_baja,
            coalesce(inc.total, 0)::int as incidencias
       from usuarios_completos u
       join personas_completas p on p.id = u.persona_id
       join persona_roles pr on pr.persona_id = p.id and pr.rol = 'entrenador'
       left join datos_federativos_persona dfp on dfp.persona_id = p.id
       left join lateral (
         select count(*) as total from operaciones o where o.tipo = 'incidencia' and o.creador_id = u.id
       ) inc on true
      where u.id = $1`,
    [usuarioId]
  )
  return rows[0] ?? null
}

/** Equipos de los que es principal o segundo, de cualquier temporada. */
export async function obtenerEquiposDeEntrenador(client: PoolClient, usuarioId: string): Promise<EquipoDeEntrenador[]> {
  const { rows } = await client.query<EquipoDeEntrenador>(
    `select e.id, e.nombre, e.temporada_id
       from equipos e
      where e.entrenador_principal_id = $1 or e.entrenador_secundario_id = $1
      order by e.nombre`,
    [usuarioId]
  )
  return rows
}

/** Las 20 últimas reasignaciones en las que cede o recibe. */
export async function obtenerReasignacionesDeEntrenador(client: PoolClient, usuarioId: string): Promise<FilaReasignacionEntrenador[]> {
  const { rows } = await client.query<FilaReasignacionEntrenador>(
    `select h.id, h.fecha_hora, e.nombre as equipo_nombre, (h.partido_id is not null) as es_partido,
            pa.nombre as anterior_nombre, pn.nombre as nuevo_nombre
       from historial_reasignaciones h
       left join equipos e on e.id = h.equipo_id
       left join usuarios ua on ua.id = h.entrenador_anterior_id
       left join personas pa on pa.id = ua.persona_id
       left join usuarios un on un.id = h.entrenador_nuevo_id
       left join personas pn on pn.id = un.persona_id
      where h.entrenador_anterior_id = $1 or h.entrenador_nuevo_id = $1
      order by h.fecha_hora desc
      limit 20`,
    [usuarioId]
  )
  return rows
}

// --- Árbitro ---------------------------------------------------------------

/** `usuarioId` es el de la cuenta del árbitro. */
export async function obtenerArbitroFicha(client: PoolClient, usuarioId: string): Promise<FilaFichaArbitro | null> {
  const { rows } = await client.query<FilaFichaArbitro>(
    `select u.id, p.id as persona_id, p.nombre, p.nombre_pila, p.primer_apellido, p.segundo_apellido, p.telefono, dfp.dni, p.email as email_contacto, p.direccion,
            u.email, u.username, u.activo, u.ultimo_login_en, p.fecha_baja
       from usuarios_completos u
       join personas_completas p on p.id = u.persona_id
       join persona_roles pr on pr.persona_id = p.id and pr.rol = 'arbitro'
       left join datos_federativos_persona dfp on dfp.persona_id = p.id
      where u.id = $1`,
    [usuarioId]
  )
  return rows[0] ?? null
}

// --- Familia ---------------------------------------------------------------

export async function obtenerFamilia(client: PoolClient, familiaId: string): Promise<FilaFamilia | null> {
  const { rows } = await client.query<FilaFamilia>('select id, activo, observaciones from familias where id = $1', [familiaId])
  return rows[0] ?? null
}

/** Tutores de la familia, el contacto principal primero. */
export async function obtenerTutoresDeFamilia(client: PoolClient, familiaId: string): Promise<FilaTutorFamilia[]> {
  const { rows } = await client.query<FilaTutorFamilia>(
    `select p.id as persona_id, u.id as usuario_id, p.nombre, p.primer_apellido, p.telefono, u.email, u.username,
            ft.es_contacto_principal, u.activo, u.ultimo_login_en, p.fecha_baja,
            exists (
              select 1 from persona_roles pr where pr.persona_id = p.id and pr.rol = 'deportista'
            ) as es_deportista
       from familia_tutores ft
       join personas_completas p on p.id = ft.persona_id
       join usuarios_completos u on u.persona_id = p.id
      where ft.familia_id = $1
      order by ft.es_contacto_principal desc, p.nombre`,
    [familiaId]
  )
  return rows
}

export async function obtenerHijosDeFamilia(client: PoolClient, familiaId: string): Promise<PersonaNombrada[]> {
  const { rows } = await client.query<PersonaNombrada>(
    `select p2.id as persona_id, p2.nombre
       from familiares_deportista fj
       join personas p2 on p2.id = fj.persona_deportista_id
      where fj.familia_id = $1
      order by p2.nombre`,
    [familiaId]
  )
  return rows
}

/** Equipos de todas las temporadas, la más reciente primero. */
export async function obtenerEquiposDelClub(client: PoolClient): Promise<EquipoDelClub[]> {
  const { rows } = await client.query<EquipoDelClub>(
    `select e.id, e.nombre, t.nombre as temporada_nombre
       from equipos e
       join temporadas t on t.id = e.temporada_id
      order by t.nombre desc, e.nombre`
  )
  return rows
}
