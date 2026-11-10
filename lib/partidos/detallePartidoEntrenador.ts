import type { PoolClient } from 'pg'

/** Fila del detalle de un partido en la vista del entrenador (`app/entrenador/partido/[id]`). `fecha_hora` llega como texto. */
export type FilaPartidoEntrenador = {
  id: string
  rival: string
  es_local: boolean
  lugar: string | null
  direccion: string | null
  jornada: string | null
  competicion: string | null
  estado: string
  origen: string
  club_id_externo: string | null
  rival_club_id_externo: string | null
  fecha_por_confirmar: boolean
  competicion_id: string | null
  posicion_propia: number | null
  posicion_rival: number | null
  balones_entregados: number | null
  todos_devueltos: boolean | null
  balones_no_devueltos: number
  cierre_material_en: string | null
  entrenador_id: string | null
  entrenador_real_id: string | null
  fecha_hora: string
  equipo_id: string
  equipo_nombre: string
  tipo_liga: string | null
  categoria: string | null
  entrenador_principal_id: string | null
  entrenador_secundario_id: string | null
  competicion_grupo: string | null
  tipo_competicion: string | null
  proveedor_code: string | null
  cancha_nombre: string | null
  pabellon_nombre: string | null
  pabellon_direccion: string | null
  entrenador_asignado_nombre: string | null
  entrenador_real_nombre: string | null
  es_admin: boolean
  /** Balones disponibles en todo el pabellón (`balones_disponibles_pabellon()`); null si es visitante. */
  balones_pabellon: number | null
}

/**
 * El partido, si `usuarioId` puede entrar (feature #587): los mismos que
 * pueden reasignarlo (`reasignar_partido()`) — admin, entrenador asignado,
 * quien lo lleva ahora y el principal o segundo del equipo. La conexión pg no
 * hereda RLS (techdebt #171), así que se acota aquí explícitamente. Los campos
 * de cabecera son los mismos que `obtenerProximoPartidoDeportista`, para
 * reutilizar `CabeceraDetallePartido`.
 */
export async function obtenerPartidoDeEntrenador(client: PoolClient, partidoId: string, usuarioId: string): Promise<FilaPartidoEntrenador | null> {
  const { rows } = await client.query<FilaPartidoEntrenador>(
    `select
       p.id, p.rival, p.es_local, p.lugar, p.direccion, p.jornada, p.competicion, p.estado, p.origen,
       p.club_id_externo, p.rival_club_id_externo, p.fecha_por_confirmar,
       p.competicion_id, p.posicion_propia, p.posicion_rival,
       p.balones_entregados, p.todos_devueltos, p.balones_no_devueltos, p.cierre_material_en,
       p.entrenador_id, p.entrenador_real_id,
       e.fecha_hora,
       eq.id as equipo_id, eq.nombre as equipo_nombre, eq.tipo_liga, eq.categoria,
       eq.entrenador_principal_id, eq.entrenador_secundario_id,
       c.grupo as competicion_grupo, c.tipo_competicion, pc.code as proveedor_code,
       ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre, pa.direccion as pabellon_direccion,
       asp.nombre as entrenador_asignado_nombre, rlp.nombre as entrenador_real_nombre,
       es_admin() as es_admin,
       case when p.es_local and pa.id is not null then balones_disponibles_pabellon(pa.id, p.tipo_balon) end as balones_pabellon
     from partidos p
     join eventos e on e.id = p.evento_id
     join equipos eq on eq.id = e.equipo_id
     left join competiciones c on c.id = p.competicion_id
     left join proveedores_competicion pc on pc.id = c.proveedor_id
     left join canchas ca on ca.id = e.cancha_id
     left join pabellones pa on pa.id = pabellon_efectivo(e.cancha_id, e.pabellon_id)
     left join usuarios asu on asu.id = p.entrenador_id
     left join personas asp on asp.id = asu.persona_id
     left join usuarios rlu on rlu.id = p.entrenador_real_id
     left join personas rlp on rlp.id = rlu.persona_id
     where p.id = $1
       and (
         es_admin()
         or p.entrenador_id = $2 or p.entrenador_real_id = $2
         or eq.entrenador_principal_id = $2 or eq.entrenador_secundario_id = $2
       )`,
    [partidoId, usuarioId]
  )
  return rows[0] ?? null
}
