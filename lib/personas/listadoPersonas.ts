import type { PoolClient } from 'pg'
import { nombreAgregadoFamilia } from '@/lib/familia/nombreFamilia'

/*
 * Lecturas del listado de Admin › Personas (`app/admin/personas/page.tsx`).
 * Los tipos los reexporta `PersonasExplorer`, que pinta las filas.
 */

export type Entrenador = {
  id: string
  persona_id: string
  nombre: string
  telefono: string | null
  email_contacto: string | null
  direccion: string | null
  email: string | null
  username: string | null
  activo: boolean
  ultimo_login_en: string | null
  /** Baja lógica (feature #585). */
  fecha_baja: string | null
  /** Feature #646: la llave envía el enlace (true) o genera una contraseña temporal (false). */
  tiene_email_recuperacion?: boolean
  /** Verificación en dos pasos activa (techdebt #1056). */
  tiene_segundo_factor?: boolean
  equipos: string[]
  temporadas: string[]
  incidencias: number
}

/**
 * `id` es `personas.id` (feature #579): un deportista menor de 14 no tiene
 * cuenta, así que `usuario_id` puede ser `null` — entonces `activo` no
 * aplica (sale `true`) y no hay acciones de acceso.
 */
export type Deportista = {
  id: string
  usuario_id: string | null
  nombre: string
  telefono: string | null
  email_contacto: string | null
  direccion: string | null
  email: string | null
  username: string | null
  activo: boolean
  ultimo_login_en: string | null
  /** Baja lógica (feature #585). */
  fecha_baja: string | null
  /** Feature #646: la llave envía el enlace (true) o genera una contraseña temporal (false). */
  tiene_email_recuperacion?: boolean
  /** Verificación en dos pasos activa (techdebt #1056). */
  tiene_segundo_factor?: boolean
  equipos: string[]
  categorias: string[]
  temporadas: string[]
}

/**
 * Árbitro (feature #875): persona con cuenta y rol `arbitro`; `id` es el de su
 * cuenta, como el entrenador. `competiciones` son las ediciones de liga que
 * tiene asignadas («Liga · Temporada») y `asignaciones` su número.
 */
export type Arbitro = {
  id: string
  persona_id: string
  nombre: string
  telefono: string | null
  email_contacto: string | null
  direccion: string | null
  email: string | null
  username: string | null
  activo: boolean
  ultimo_login_en: string | null
  /** Baja lógica (feature #585). */
  fecha_baja: string | null
  /** Feature #646: la llave envía el enlace (true) o genera una contraseña temporal (false). */
  tiene_email_recuperacion?: boolean
  /** Verificación en dos pasos activa (techdebt #1056). */
  tiene_segundo_factor?: boolean
  asignaciones: number
  competiciones: string[]
}

type TutorFamilia = {
  nombre: string
  telefono: string | null
  email: string | null
  username: string | null
  esContactoPrincipal: boolean
}

export type Familia = {
  id: string
  /** Agregado — "Familia <apellidos de los tutores>" (ver lib/familia/nombreFamilia.ts). */
  nombre: string
  activo: boolean
  tutores: TutorFamilia[]
  contactoPrincipal: TutorFamilia | null
  hijos: string[]
  equipos: string[]
  temporadas: string[]
}

export type DeportistaSeleccionable = { id: string; nombre: string }

export async function obtenerEntrenadoresListado(client: PoolClient): Promise<Entrenador[]> {
  const { rows } = await client.query<Entrenador>(
    `select u.id, p.id as persona_id, p.nombre, p.telefono, p.email as email_contacto, p.direccion,
            u.email, u.username, u.activo, u.ultimo_login_en, p.fecha_baja,
            coalesce(eq.equipos, '{}') as equipos,
            coalesce(eq.temporadas, '{}') as temporadas,
            coalesce(inc.total, 0)::int as incidencias
       from usuarios_completos u
       join personas_completas p on p.id = u.persona_id
       join persona_roles pr on pr.persona_id = p.id and pr.rol = 'entrenador'
       left join lateral (
         select array_agg(distinct e.nombre order by e.nombre) as equipos,
                array_agg(distinct t.nombre) as temporadas
           from equipos e
           join temporadas t on t.id = e.temporada_id
          where e.entrenador_principal_id = u.id or e.entrenador_secundario_id = u.id
       ) eq on true
       left join lateral (
         select count(*) as total from operaciones o where o.tipo = 'incidencia' and o.creador_id = u.id
       ) inc on true
      order by p.nombre`
  )
  return rows
}

/** Árbitros (feature #875): con las ediciones de liga que tienen asignadas. */
export async function obtenerArbitrosListado(client: PoolClient): Promise<Arbitro[]> {
  const { rows } = await client.query<Arbitro>(
    `select u.id, p.id as persona_id, p.nombre, p.telefono, p.email as email_contacto, p.direccion,
            u.email, u.username, u.activo, u.ultimo_login_en, p.fecha_baja,
            coalesce(asg.total, 0)::int as asignaciones,
            coalesce(asg.competiciones, '{}') as competiciones
       from usuarios_completos u
       join personas_completas p on p.id = u.persona_id
       join persona_roles pr on pr.persona_id = p.id and pr.rol = 'arbitro'
       left join lateral (
         select count(*) as total,
                array_agg(distinct (pc.nombre || ' · ' || t.nombre)) as competiciones
           from liga_arbitros_asignaciones a
           join liga_ediciones e on e.id = a.edicion_id
           join proveedores_competicion pc on pc.id = e.proveedor_id
           join temporadas t on t.id = e.temporada_id
          where a.persona_id = p.id
       ) asg on true
      order by p.nombre`
  )
  return rows
}

export async function obtenerDeportistasListado(client: PoolClient): Promise<Deportista[]> {
  const { rows } = await client.query<Deportista>(
    `select p.id, u.id as usuario_id, p.nombre, p.telefono, p.email as email_contacto, p.direccion,
            u.email, u.username, coalesce(u.activo, true) as activo, u.ultimo_login_en, p.fecha_baja,
            coalesce(eq.equipos, '{}') as equipos,
            coalesce(eq.categorias, '{}') as categorias,
            coalesce(eq.temporadas, '{}') as temporadas
       from personas_completas p
       join persona_roles pr on pr.persona_id = p.id and pr.rol = 'deportista'
       left join usuarios_completos u on u.persona_id = p.id
       left join lateral (
         select array_agg(distinct e.nombre order by e.nombre) as equipos,
                array_agg(distinct e.categoria) as categorias,
                array_agg(distinct t.nombre) as temporadas
           from equipo_deportistas ej
           join equipos e on e.id = ej.equipo_id
           join temporadas t on t.id = e.temporada_id
          where ej.persona_id = p.id and ej.fecha_baja is null
       ) eq on true
      order by p.nombre`
  )
  return rows
}

/**
 * Agrupado por unidad familiar, no una fila por tutor (issue #303): una
 * familia con dos tutores sale una sola vez, con los dos dentro.
 */
export async function obtenerFamiliasListado(client: PoolClient): Promise<Familia[]> {
  const { rows: familiasRows } = await client.query<{
    id: string
    activo: boolean
    hijos: string[]
    equipos: string[]
    temporadas: string[]
  }>(
    `select f.id, f.activo,
            coalesce(hi.hijos, '{}') as hijos,
            coalesce(eq.equipos, '{}') as equipos,
            coalesce(eq.temporadas, '{}') as temporadas
       from familias f
       left join lateral (
         select array_agg(distinct ph.nombre order by ph.nombre) as hijos
           from familiares_deportista fj
           join personas ph on ph.id = fj.persona_deportista_id
          where fj.familia_id = f.id
       ) hi on true
       left join lateral (
         select array_agg(distinct e.nombre order by e.nombre) as equipos,
                array_agg(distinct t.nombre) as temporadas
           from familiares_deportista fj
           join equipo_deportistas ej on ej.persona_id = fj.persona_deportista_id and ej.fecha_baja is null
           join equipos e on e.id = ej.equipo_id
           join temporadas t on t.id = e.temporada_id
          where fj.familia_id = f.id
       ) eq on true
      order by f.created_at`
  )

  const { rows: tutoresRows } = await client.query<{
    familia_id: string
    nombre: string
    primer_apellido: string
    telefono: string | null
    email: string | null
    username: string | null
    es_contacto_principal: boolean
  }>(
    `select ft.familia_id, p.nombre, p.primer_apellido, p.telefono, u.email, u.username, ft.es_contacto_principal
       from familia_tutores ft
       join personas_completas p on p.id = ft.persona_id
       join usuarios_completos u on u.persona_id = p.id
      order by ft.es_contacto_principal desc, p.nombre`
  )

  return familiasRows.map((f) => {
    const tutores = tutoresRows
      .filter((t) => t.familia_id === f.id)
      .map((t) => ({
        nombre: t.nombre,
        telefono: t.telefono,
        email: t.email,
        username: t.username,
        esContactoPrincipal: t.es_contacto_principal,
      }))
    const contactoPrincipal = tutores.find((t) => t.esContactoPrincipal) ?? tutores[0] ?? null

    return {
      id: f.id,
      nombre: nombreAgregadoFamilia(tutoresRows.filter((t) => t.familia_id === f.id).map((t) => t.primer_apellido)),
      activo: f.activo,
      tutores,
      contactoPrincipal,
      hijos: f.hijos,
      equipos: f.equipos,
      temporadas: f.temporadas,
    }
  })
}

/** Todas las personas con rol deportista, para vincularlas a una familia nueva. */
export async function obtenerDeportistasSeleccionables(client: PoolClient): Promise<DeportistaSeleccionable[]> {
  const { rows } = await client.query<DeportistaSeleccionable>(
    `select p.id, p.nombre
       from personas p
       join persona_roles pr on pr.persona_id = p.id and pr.rol = 'deportista'
      order by p.nombre`
  )
  return rows
}
