import type { PoolClient } from 'pg'
import { construirFechaHora, sumarDias } from '@/lib/zonaHoraria'
import type { FilaPartidoCuadrante, FilaPuntualCuadrante } from './tiposSemanaCuadrante'

/*
 * Lecturas de la semana de los cuadrantes de Admin y Entrenador que no
 * comparten el motor de `construirSemanaCuadrante.ts`. `inicioSemana` y
 * `finSemana` son días (YYYY-MM-DD) en la zona del club, ambos incluidos.
 */

type SemanaCuadrante = { zona: string; inicioSemana: string; finSemana: string }

/** Fila de un entrenamiento puntual de la semana del cuadrante de Admin, con su equipo y su cancha/pabellón. */
export type FilaPuntualAdminCuadrante = {
  id: string
  fecha_hora: string
  duracion_minutos: number | null
  balones_perdidos: number
  estado: string
  motivo_cancelacion: string | null
  entrenador_real_id: string | null
  equipo_id: string
  equipo_nombre: string
  equipo_tipo_liga: string | null
  equipo_categoria: string | null
  equipo_temporada_id: string
  equipo_entrenador_principal_id: string | null
  equipo_entrenador_secundario_id: string | null
  // left join: nulos si el evento no tuviera cancha.
  cancha_id: string | null
  cancha_nombre: string | null
  pabellon_id: string | null
  pabellon_nombre: string | null
}

function limitesSemana({ zona, inicioSemana, finSemana }: SemanaCuadrante): [string, string] {
  return [construirFechaHora(zona, inicioSemana, '00:00'), construirFechaHora(zona, sumarDias(finSemana, 1), '00:00')]
}

/** Entrenamientos puntuales (sin horario) de la semana, leídos de `sesiones`/`eventos` (Admin). */
export async function obtenerPuntualesSemanaAdmin(client: PoolClient, semana: SemanaCuadrante): Promise<FilaPuntualAdminCuadrante[]> {
  const { rows } = await client.query<FilaPuntualAdminCuadrante>(
    `select
       s.id, e.fecha_hora, e.duracion_minutos, s.balones_perdidos, s.estado, e.motivo_cancelacion, s.entrenador_real_id,
       eq.id as equipo_id, eq.nombre as equipo_nombre, eq.tipo_liga as equipo_tipo_liga, eq.categoria as equipo_categoria, eq.temporada_id as equipo_temporada_id,
       eq.entrenador_principal_id as equipo_entrenador_principal_id, eq.entrenador_secundario_id as equipo_entrenador_secundario_id,
       ca.id as cancha_id, ca.nombre as cancha_nombre, pa.id as pabellon_id, pa.nombre as pabellon_nombre
     from sesiones s
     join eventos e on e.id = s.evento_id
     join equipos eq on eq.id = e.equipo_id
     left join canchas ca on ca.id = e.cancha_id
     left join pabellones pa on pa.id = pabellon_efectivo(e.cancha_id, e.pabellon_id)
     where e.horario_planificado_id is null
       and e.fecha_hora >= $1 and e.fecha_hora < $2`,
    limitesSemana(semana)
  )
  return rows
}

/** Entrenamientos puntuales de la semana con la RPC `cuadrante_entrenamientos_puntuales()` (Entrenador, Deportista y Familia). */
export async function obtenerPuntualesCuadrante(client: PoolClient, inicioSemana: string, finSemana: string): Promise<FilaPuntualCuadrante[]> {
  const { rows } = await client.query<FilaPuntualCuadrante>('select * from cuadrante_entrenamientos_puntuales($1, $2)', [
    inicioSemana,
    finSemana,
  ])
  return rows
}

/**
 * Partidos de la semana con fecha confirmada, sin filtrar por entrenador
 * (issue #476: cualquiera ve el cuadrante entero). Cada pantalla los filtra
 * después por sus filtros y por «Mostrar partidos».
 */
export async function obtenerPartidosSemanaCuadrante(client: PoolClient, semana: SemanaCuadrante): Promise<FilaPartidoCuadrante[]> {
  const { rows } = await client.query<FilaPartidoCuadrante>(
    `select
       pa.id, pa.rival, pa.es_local, pa.lugar, pa.jornada, pa.competicion, pa.estado, coalesce(pa.entrenador_real_id, pa.entrenador_id) as entrenador_id,
       e.fecha_hora, e.duracion_minutos,
       eq.id as equipo_id, eq.nombre as equipo_nombre, eq.tipo_liga as equipo_tipo_liga, eq.categoria as equipo_categoria,
       ca.id as cancha_id, ca.nombre as cancha_nombre, pab.id as pabellon_id, pab.nombre as pabellon_nombre,
       array(select canchas_ocupadas_evento(e.id)) as canchas_ocupadas
     from partidos pa
     join eventos e on e.id = pa.evento_id
     join equipos eq on eq.id = e.equipo_id
     left join canchas ca on ca.id = e.cancha_id
     left join pabellones pab on pab.id = pabellon_efectivo(e.cancha_id, e.pabellon_id)
     where e.fecha_hora >= $1 and e.fecha_hora < $2
       and not pa.fecha_por_confirmar`,
    limitesSemana(semana)
  )
  return rows
}
