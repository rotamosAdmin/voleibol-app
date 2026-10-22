import type { PoolClient } from 'pg'
import { zonaClubDe } from '@/lib/club'
import { construirFechaHora, fechaHoyEnZonaClub, sumarDias } from '@/lib/zonaHoraria'

/*
 * Lecturas y ajustes automáticos de la pantalla de sesión del entrenador
 * (`app/entrenador/sesion/[id]/page.tsx`).
 */

// fecha_hora (timestamptz) llega como texto — lib/db/pool.ts.
export type FilaSesion = {
  id: string
  fecha_hora: string
  duracion_minutos: number | null
  balones_recibidos: number | null
  balones_recibidos_confirmado: boolean
  balones_perdidos: number
  estado: string
  cancha_id: string | null
  tipo_balon: string
  nota_horario_real: string | null
  conflicto_aviso: string | null
  motivo_cancelacion: string | null
  entrenador_asignado_id: string | null
  entrenador_real_id: string | null
  horario_planificado_id: string | null
  horario_fusionado_con_id: string | null
  equipo_nombre: string
  equipo_tipo_liga: string | null
  equipo_entrenador_principal_id: string | null
  equipo_entrenador_secundario_id: string | null
  cancha_nombre: string
  pabellon_nombre: string
  pabellon_direccion: string | null
  entrenador_real_nombre: string | null
  entrenador_asignado_nombre: string | null
  comentario_cierre_automatico: string | null
}

export type FilaSesionPareja = Pick<
  FilaSesion,
  'id' | 'balones_recibidos' | 'balones_recibidos_confirmado' | 'balones_perdidos' | 'estado' | 'cancha_id' | 'tipo_balon' | 'cancha_nombre'
>

/**
 * La sesión, si `usuarioId` puede verla. Replica exactamente las 2 policies
 * de SELECT de "sesiones", que Postgres combina con OR: "Entrenador ve sus
 * sesiones o admin ve todas" (asignado/real/admin) y "Segundo entrenador ve
 * las sesiones de su equipo" — la conexión pg no hereda RLS (techdebt #173).
 * NO incluye "principal del equipo": esa policy no existe para sesiones.
 * `horario_fusionado_con_id` (issue #261) dice si su horario está fusionado
 * con otro (issue #259).
 */
export async function obtenerSesionDeEntrenador(client: PoolClient, sesionId: string, usuarioId: string): Promise<FilaSesion | null> {
  const { rows } = await client.query<FilaSesion>(
    `select
       s.id, e.fecha_hora, e.duracion_minutos, s.balones_recibidos, s.balones_recibidos_confirmado, s.balones_perdidos,
       s.estado, e.cancha_id, s.tipo_balon, s.nota_horario_real, e.conflicto_aviso, e.motivo_cancelacion,
       s.entrenador_asignado_id, s.entrenador_real_id, e.horario_planificado_id, h.fusionado_con_id as horario_fusionado_con_id,
       eq.nombre as equipo_nombre, eq.tipo_liga as equipo_tipo_liga,
       eq.entrenador_principal_id as equipo_entrenador_principal_id,
       eq.entrenador_secundario_id as equipo_entrenador_secundario_id,
       ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre, pa.direccion as pabellon_direccion,
       prp.nombre as entrenador_real_nombre,
       pa2p.nombre as entrenador_asignado_nombre,
       hca.comentario as comentario_cierre_automatico
     from sesiones s
     join eventos e on e.id = s.evento_id
     join equipos eq on eq.id = e.equipo_id
     left join canchas ca on ca.id = e.cancha_id
     left join pabellones pa on pa.id = coalesce(ca.pabellon_id, e.pabellon_id)
     left join horarios_planificados h on h.id = e.horario_planificado_id
     left join usuarios pru on pru.id = s.entrenador_real_id
     left join personas prp on prp.id = pru.persona_id
     left join usuarios pa2u on pa2u.id = s.entrenador_asignado_id
     left join personas pa2p on pa2p.id = pa2u.persona_id
     left join historial_cierres_automaticos hca on hca.sesion_id = s.id
     where s.id = $1
       and (
         s.entrenador_asignado_id = $2 or s.entrenador_real_id = $2 or es_admin()
         or exists (select 1 from equipos where id = e.equipo_id and entrenador_secundario_id = $2)
       )`,
    [sesionId, usuarioId]
  )
  return rows[0] ?? null
}

/**
 * Sesión de la otra pista del mismo entrenamiento fusionado, del mismo día
 * (en la zona del club) que `fechaHora`. Puede no existir todavía si el otro
 * horario no se ha materializado (se generan de forma perezosa).
 */
export async function obtenerSesionPareja(client: PoolClient, horarioFusionadoConId: string, fechaHora: string): Promise<FilaSesionPareja | null> {
  const zona = await zonaClubDe(client)
  const dia = fechaHoyEnZonaClub(zona, new Date(fechaHora)).fechaISO
  const { rows } = await client.query<FilaSesionPareja>(
    `select s.id, s.balones_recibidos, s.balones_recibidos_confirmado, s.balones_perdidos,
              s.estado, e.cancha_id, s.tipo_balon, ca.nombre as cancha_nombre
         from sesiones s
         join eventos e on e.id = s.evento_id
         left join canchas ca on ca.id = e.cancha_id
        where e.horario_planificado_id = $1
          and e.fecha_hora >= $2 and e.fecha_hora < $3`,
    [horarioFusionadoConId, construirFechaHora(zona, dia, '00:00'), construirFechaHora(zona, sumarDias(dia, 1), '00:00')]
  )
  return rows[0] ?? null
}

/** Pasa a "en_curso" las sesiones indicadas (la principal y, si está fusionada, su pareja). */
export async function marcarSesionesEnCurso(client: PoolClient, sesionIds: string[]): Promise<void> {
  for (const id of sesionIds) {
    await client.query("update sesiones set estado = 'en_curso' where id = $1", [id])
  }
}

/**
 * Mientras nadie haya confirmado los balones recibidos, los iguala a los
 * disponibles en la cancha (`actualizar_balones_automatico()`). Devuelve el
 * valor nuevo, o null si no ha cambiado.
 */
export async function ajustarBalonesRecibidos(
  client: PoolClient,
  sesion: { id: string; cancha_id: string | null; tipo_balon: string; balones_recibidos: number | null }
): Promise<number | null> {
  const { rows } = await client.query<{ disponibles: number }>('select balones_disponibles_cancha($1, $2) as disponibles', [
    sesion.cancha_id,
    sesion.tipo_balon,
  ])
  const disponibles = rows[0]?.disponibles
  if (typeof disponibles !== 'number' || disponibles === sesion.balones_recibidos) return null
  await client.query('select actualizar_balones_automatico($1, $2)', [sesion.id, disponibles])
  return disponibles
}
