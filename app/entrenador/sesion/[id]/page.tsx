import { redirect, notFound } from 'next/navigation'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import PantallaSesion from './PantallaSesion'

export default async function PaginaSesion({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  // supabase (SDK) se conserva solo para las 3 RPC de más abajo
  // (entrenadores_activos, balones_disponibles_cancha,
  // sesion_sigue_en_conflicto) — fuera de alcance de la 120.2, que solo
  // migra la resolución de identidad.
  const supabase = await crearClienteSupabaseServidor()

  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const [sesionFila, { data: entrenadores }] = await Promise.all([
    conTransaccion(async (client) => {
      // Replica exactamente las 2 policies de SELECT de "sesiones", que
      // Postgres combina con OR (RLS con varias policies permisivas):
      // "Entrenador ve sus sesiones o admin ve todas" (asignado/real/admin)
      // y "Segundo entrenador ve las sesiones de su equipo" — la conexión pg
      // no hereda RLS (techdebt #173). Ojo: NO incluye "principal del
      // equipo" (esa policy no existe para sesiones, aunque el código de más
      // abajo calcule esPrincipalDelEquipo) — se mantiene el mismo
      // comportamiento exacto, no se "corrige" como efecto colateral de la
      // migración.
      const { rows } = await client.query(
        `select
           s.id, s.fecha_hora, s.duracion_minutos, s.balones_recibidos, s.balones_recibidos_confirmado, s.balones_perdidos,
           s.estado, s.cancha_id, s.tipo_balon, s.nota_horario_real, s.conflicto_aviso, s.motivo_cancelacion,
           s.entrenador_asignado_id, s.entrenador_real_id, s.horario_planificado_id,
           eq.nombre as equipo_nombre, eq.tipo_liga as equipo_tipo_liga,
           eq.entrenador_principal_id as equipo_entrenador_principal_id,
           eq.entrenador_secundario_id as equipo_entrenador_secundario_id,
           ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre,
           prp.nombre as entrenador_real_nombre,
           pa2p.nombre as entrenador_asignado_nombre,
           hca.comentario as comentario_cierre_automatico
         from sesiones s
         join equipos eq on eq.id = s.equipo_id
         left join canchas ca on ca.id = s.cancha_id
         left join pabellones pa on pa.id = ca.pabellon_id
         left join usuarios pru on pru.id = s.entrenador_real_id
         left join personas prp on prp.id = pru.persona_id
         left join usuarios pa2u on pa2u.id = s.entrenador_asignado_id
         left join personas pa2p on pa2p.id = pa2u.persona_id
         left join historial_cierres_automaticos hca on hca.sesion_id = s.id
         where s.id = $1
           and (
             s.entrenador_asignado_id = $2 or s.entrenador_real_id = $2 or es_admin()
             or exists (select 1 from equipos where id = s.equipo_id and entrenador_secundario_id = $2)
           )`,
        [id, usuarioId]
      )
      return rows[0] ?? null
    }, usuarioId),
    supabase.rpc('entrenadores_activos'),
  ])

  if (!sesionFila) notFound()

  const sesion = {
    id: sesionFila.id,
    fecha_hora: sesionFila.fecha_hora,
    duracion_minutos: sesionFila.duracion_minutos,
    balones_recibidos: sesionFila.balones_recibidos,
    balones_recibidos_confirmado: sesionFila.balones_recibidos_confirmado,
    balones_perdidos: sesionFila.balones_perdidos,
    estado: sesionFila.estado,
    cancha_id: sesionFila.cancha_id,
    tipo_balon: sesionFila.tipo_balon,
    nota_horario_real: sesionFila.nota_horario_real,
    conflicto_aviso: sesionFila.conflicto_aviso,
    motivo_cancelacion: sesionFila.motivo_cancelacion,
    entrenador_asignado_id: sesionFila.entrenador_asignado_id,
    entrenador_real_id: sesionFila.entrenador_real_id,
    horario_planificado_id: sesionFila.horario_planificado_id,
    comentario_cierre_automatico: sesionFila.comentario_cierre_automatico,
    equipos: {
      nombre: sesionFila.equipo_nombre,
      tipo_liga: sesionFila.equipo_tipo_liga,
      entrenador_principal_id: sesionFila.equipo_entrenador_principal_id,
      entrenador_secundario_id: sesionFila.equipo_entrenador_secundario_id,
    },
    canchas: { nombre: sesionFila.cancha_nombre, pabellones: { nombre: sesionFila.pabellon_nombre } },
    entrenador_real: sesionFila.entrenador_real_nombre ? { nombre: sesionFila.entrenador_real_nombre } : null,
    entrenador_asignado: sesionFila.entrenador_asignado_nombre ? { nombre: sesionFila.entrenador_asignado_nombre } : null,
  }

  const esPrincipalDelEquipo = (sesion.equipos as any)?.entrenador_principal_id === usuarioId
  const esSegundoDelEquipo = (sesion.equipos as any)?.entrenador_secundario_id === usuarioId
  const puedeCancelar = esPrincipalDelEquipo || esSegundoDelEquipo
    || sesion.entrenador_asignado_id === usuarioId || sesion.entrenador_real_id === usuarioId
  const esSuya = sesion.entrenador_asignado_id === usuarioId || sesion.entrenador_real_id === usuarioId || esSegundoDelEquipo || esPrincipalDelEquipo
  if (!esSuya) redirect('/entrenador')

  // Solo pasa a "en_curso" cuando la abre quien realmente la va a llevar
  // (entrenador_real_id). Si la abre el segundo entrenador solo para
  // consultarla, no debe cambiar de estado — el principal ni se ha
  // enterado todavía.
  if (sesion.estado === 'pendiente' && usuarioId === sesion.entrenador_real_id) {
    await conTransaccion(async (client) => {
      await client.query("update sesiones set estado = 'en_curso' where id = $1", [sesion.id])
    }, usuarioId)
    sesion.estado = 'en_curso'
  }

  if (!sesion.balones_recibidos_confirmado && sesion.estado !== 'finalizada' && sesion.estado !== 'cancelada') {
    const { data: disponibles } = await supabase.rpc('balones_disponibles_cancha', {
      p_cancha_id: sesion.cancha_id,
      p_tipo_balon: sesion.tipo_balon,
    })

    if (typeof disponibles === 'number' && disponibles !== sesion.balones_recibidos) {
      await conTransaccion(async (client) => {
        await client.query('select actualizar_balones_automatico($1, $2)', [sesion.id, disponibles])
      }, usuarioId)
      sesion.balones_recibidos = disponibles
    }
  }

  let huecoLibre = false
  if (sesion.estado === 'cancelada') {
    const { data: sigueEnConflicto } = await supabase.rpc('sesion_sigue_en_conflicto', { p_sesion_id: sesion.id })
    huecoLibre = !sigueEnConflicto
  }

  return (
    <PantallaSesion
      sesion={sesion as any}
      entrenadores={entrenadores ?? []}
      usuarioId={usuarioId}
      puedeCancelar={puedeCancelar}
      huecoLibre={huecoLibre}
    />
  )
}
