import type { PoolClient } from 'pg'
import { condicionSolicitudRestablecimiento } from './solicitudRestablecimiento'

/*
 * Lecturas de la bandeja de Operaciones (`app/admin/operaciones/page.tsx`).
 */

// fecha_hora/resuelta_en (timestamptz) llegan como texto — lib/db/pool.ts.
export type FilaOperacion = {
  id: string
  tipo: 'incidencia' | 'tarea' | 'alerta' | 'solicitud'
  estado: 'abierta' | 'resuelta'
  prioridad: string | null
  area_responsable: string
  responsable_id: string | null
  fecha_hora: string
  descripcion: string | null
  resuelta_en: string | null
  responsable_nombre: string | null
  creador_nombre: string | null
  resuelta_por_nombre: string | null
  persona_nombre: string | null
  equipo_nombre: string | null
  sesion_equipo_nombre: string | null
  sesion_cancha_nombre: string | null
  sesion_pabellon_nombre: string | null
  partido_rival: string | null
  partido_equipo_nombre: string | null
  general_pabellon_nombre: string | null
  general_cancha_nombre: string | null
  incidencia_subtipo: string | null
  tiene_foto: boolean | null
  foto_error: string | null
  es_solicitud_restablecimiento: boolean | null
}

export type ResponsableDisponible = { id: string; nombre: string }

/** Operaciones que cumplen `filtro` (`filtroOperacionesVisibles()`), la más reciente primero. */
export async function obtenerOperacionesVisibles(client: PoolClient, filtro: string): Promise<FilaOperacion[]> {
  const { rows } = await client.query<FilaOperacion>(
    `select
       o.id, o.tipo, o.estado, o.prioridad, o.area_responsable, o.responsable_id, o.fecha_hora, o.descripcion,
       o.resuelta_en,
       respp.nombre as responsable_nombre,
       creap.nombre as creador_nombre,
       resp2.nombre as resuelta_por_nombre,
       pp.nombre as persona_nombre,
       eq.nombre as equipo_nombre,
       seq.nombre as sesion_equipo_nombre, sca.nombre as sesion_cancha_nombre, spa.nombre as sesion_pabellon_nombre,
       pa.rival as partido_rival, peq.nombre as partido_equipo_nombre,
       gpa.nombre as general_pabellon_nombre, gca.nombre as general_cancha_nombre,
       i.tipo as incidencia_subtipo, i.foto_ruta is not null as tiene_foto, i.foto_error,
       (o.estado = 'abierta' and ${condicionSolicitudRestablecimiento('o')}) as es_solicitud_restablecimiento
     from operaciones o
     left join usuarios respu on respu.id = o.responsable_id
     left join personas respp on respp.id = respu.persona_id
     left join usuarios creau on creau.id = o.creador_id
     left join personas creap on creap.id = creau.persona_id
     left join usuarios resu2 on resu2.id = o.resuelta_por
     left join personas resp2 on resp2.id = resu2.persona_id
     left join personas pp on pp.id = o.persona_id
     left join equipos eq on eq.id = o.equipo_id
     left join sesiones s on s.id = o.sesion_id
     left join eventos se on se.id = s.evento_id
     left join equipos seq on seq.id = se.equipo_id
     left join canchas sca on sca.id = se.cancha_id
     left join pabellones spa on spa.id = pabellon_efectivo(se.cancha_id, se.pabellon_id)
     left join partidos pa on pa.id = o.partido_id
     left join eventos pae on pae.id = pa.evento_id
     left join equipos peq on peq.id = pae.equipo_id
     left join pabellones gpa on gpa.id = o.pabellon_id
     left join canchas gca on gca.id = o.cancha_id
     -- Solo para tipo='incidencia': operaciones.id == incidencias.id
     -- (crear_operacion_para_incidencia() los iguala al crear la
     -- fila) — foto_ruta/foto_error y el subtipo fino (red/poste/...)
     -- no tienen equivalente en "operaciones" (docs/DATABASE.md).
     left join incidencias i on i.id = o.id
     where ${filtro}
     order by o.fecha_hora desc`
  )
  return rows
}

/**
 * Personas con acceso real a la bandeja, para el selector de responsable:
 * admins, directores técnicos (feature #603) y responsables de material
 * (#604). Una operación asignada a uno pasa a ser visible para todos los de
 * su rol.
 */
export async function obtenerResponsablesDisponibles(client: PoolClient): Promise<ResponsableDisponible[]> {
  const { rows } = await client.query<ResponsableDisponible>(
    `select distinct u.id, p.nombre
       from usuarios u
       join personas p on p.id = u.persona_id
       join persona_roles pr on pr.persona_id = p.id and pr.rol in ('admin', 'director_tecnico', 'responsable_material')
      where u.activo = true
      order by p.nombre`
  )
  return rows
}
