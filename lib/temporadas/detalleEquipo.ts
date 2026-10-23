import type { PoolClient } from 'pg'
import type { Capitania } from '@/lib/capitaniaEquipo'
import type { DeportistaSeleccionable } from '@/lib/personas/listadoPersonas'

/*
 * Lecturas de la ficha de un equipo de una temporada
 * (`app/admin/temporadas/[id]/equipos/[equipoId]/page.tsx`).
 */

export type FilaEquipo = {
  id: string
  nombre: string
  tipo_liga: string
  categoria: string
  genero: string
  entrenador_principal_id: string | null
  entrenador_secundario_id: string | null
  entrenador_principal_nombre: string | null
  entrenador_secundario_nombre: string | null
  // Feature #75: fecha de fin de la temporada (YYYY-MM-DD), tope y valor por defecto de la vigencia de un horario.
  temporada_fin: string
}

export type FilaHorario = {
  id: string
  dia_semana: number
  hora_inicio: string
  duracion_minutos: number
  cancha_id: string
  entrenador_habitual_id: string | null
  fusionado_con_id: string | null
  // Feature #827: horario de otro equipo con el que comparte entrenamiento, y su equipo.
  compartido_con_id: string | null
  compartido_con_equipo: string | null
  // Feature #75: vigencia del horario (YYYY-MM-DD).
  vigente_desde: string
  vigente_hasta: string | null
  cancha_nombre: string | null
  pabellon_nombre: string | null
  entrenador_nombre: string | null
}

// fecha_hora (timestamptz) llega como texto — lib/db/pool.ts.
export type FilaPuntualEquipo = {
  id: string
  fecha_hora: string
  duracion_minutos: number | null
  estado: string
  balones_perdidos: number | null
  cancha_nombre: string | null
  pabellon_nombre: string | null
  entrenador_real_nombre: string | null
}

export type FilaDeportistaEquipo = {
  id: string
  persona_id: string
  fecha_alta: string
  fecha_baja: string | null
  dorsal_camiseta: number | null
  capitania: Capitania | null
  nombre: string
}

/** El equipo con sus entrenadores, o null si no es de esa temporada. */
export async function obtenerEquipoDeTemporada(client: PoolClient, equipoId: string, temporadaId: string): Promise<FilaEquipo | null> {
  const { rows } = await client.query<FilaEquipo>(
    `select
       eq.id, eq.nombre, eq.tipo_liga, eq.categoria, eq.genero,
       eq.entrenador_principal_id, eq.entrenador_secundario_id,
       ppp.nombre as entrenador_principal_nombre, psp.nombre as entrenador_secundario_nombre,
       (select t.fecha_fin::text from temporadas t where t.id = eq.temporada_id) as temporada_fin
     from equipos eq
     left join usuarios pp on pp.id = eq.entrenador_principal_id
     left join personas ppp on ppp.id = pp.persona_id
     left join usuarios ps on ps.id = eq.entrenador_secundario_id
     left join personas psp on psp.id = ps.persona_id
     where eq.id = $1 and eq.temporada_id = $2`,
    [equipoId, temporadaId]
  )
  return rows[0] ?? null
}

/** Horarios del equipo por día de la semana, con su cancha, su entrenador habitual y el equipo con el que comparte. */
export async function obtenerHorariosDeEquipo(client: PoolClient, equipoId: string): Promise<FilaHorario[]> {
  const { rows } = await client.query<FilaHorario>(
    `select
       h.id, h.dia_semana, h.hora_inicio, h.duracion_minutos, h.cancha_id, h.entrenador_habitual_id, h.fusionado_con_id,
       h.vigente_desde::text as vigente_desde, h.vigente_hasta::text as vigente_hasta,
       h.compartido_con_id, eqc.nombre as compartido_con_equipo,
       ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre, pep.nombre as entrenador_nombre
     from horarios_planificados h
     left join canchas ca on ca.id = h.cancha_id
     left join pabellones pa on pa.id = ca.pabellon_id
     left join usuarios pe on pe.id = h.entrenador_habitual_id
     left join personas pep on pep.id = pe.persona_id
     left join horarios_planificados hc on hc.id = h.compartido_con_id
     left join equipos eqc on eqc.id = hc.equipo_id
     where h.equipo_id = $1
     order by h.dia_semana`,
    [equipoId]
  )
  return rows
}

/** Los 30 últimos entrenamientos puntuales (sin horario) del equipo. */
export async function obtenerPuntualesDeEquipo(client: PoolClient, equipoId: string): Promise<FilaPuntualEquipo[]> {
  const { rows } = await client.query<FilaPuntualEquipo>(
    `select
       s.id, e.fecha_hora, e.duracion_minutos, s.estado, s.balones_perdidos,
       ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre, prp.nombre as entrenador_real_nombre
     from sesiones s
     join eventos e on e.id = s.evento_id
     left join canchas ca on ca.id = e.cancha_id
     left join pabellones pa on pa.id = pabellon_efectivo(e.cancha_id, e.pabellon_id)
     left join usuarios pr on pr.id = s.entrenador_real_id
     left join personas prp on prp.id = pr.persona_id
     where e.equipo_id = $1 and e.horario_planificado_id is null
     order by e.fecha_hora desc
     limit 30`,
    [equipoId]
  )
  return rows
}

/** Altas del equipo, las vigentes primero. */
export async function obtenerDeportistasDeEquipo(client: PoolClient, equipoId: string): Promise<FilaDeportistaEquipo[]> {
  const { rows } = await client.query<FilaDeportistaEquipo>(
    `select ej.id, ej.persona_id, ej.fecha_alta, ej.fecha_baja, ej.dorsal_camiseta, ej.capitania, p.nombre
       from equipo_deportistas ej
       join personas p on p.id = ej.persona_id
      where ej.equipo_id = $1
      order by (ej.fecha_baja is null) desc, p.nombre`,
    [equipoId]
  )
  return rows
}

/**
 * Personas con rol deportista sin alta activa en ningún equipo de la
 * temporada (feature #638: un solo equipo por temporada) — sí pueden tenerla
 * en otra temporada, o haber causado baja de este mismo.
 */
export async function obtenerDeportistasSinEquipoEnTemporada(client: PoolClient, temporadaId: string): Promise<DeportistaSeleccionable[]> {
  const { rows } = await client.query<DeportistaSeleccionable>(
    `select p.id, p.nombre
       from personas p
       join persona_roles pr on pr.persona_id = p.id and pr.rol = 'deportista'
      where not exists (
        select 1 from equipo_deportistas ej
          join equipos e on e.id = ej.equipo_id
         where ej.persona_id = p.id and e.temporada_id = $1 and ej.fecha_baja is null
      )
      order by p.nombre`,
    [temporadaId]
  )
  return rows
}
