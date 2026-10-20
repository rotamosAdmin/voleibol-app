import { redirect, notFound } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import PantallaSesion from './PantallaSesion'
import { entrenamientoTerminado } from '@/lib/entrenamientoTerminado'
import { fechaHoyEnZonaClub, construirFechaHora, sumarDias } from '@/lib/zonaHoraria'
import { zonaClubDe } from '@/lib/club'

// fecha_hora (timestamptz) llega como texto — lib/db/pool.ts.
type FilaSesion = {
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

type FilaSesionPareja = Pick<
  FilaSesion,
  'id' | 'balones_recibidos' | 'balones_recibidos_confirmado' | 'balones_perdidos' | 'estado' | 'cancha_id' | 'tipo_balon' | 'cancha_nombre'
>

export default async function PaginaSesion({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const [sesionFila, { rows: entrenadores }] = await Promise.all([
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
      // Issue #261: h.fusionado_con_id deja saber si el horario de esta
      // sesión está fusionado (issue #259) con otro — de ahí se busca la
      // sesión "pareja" de hoy más abajo, para presentarlas como una única
      // sesión.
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
        [id, usuarioId]
      )
      const fila = rows[0]
      if (!fila) return null

      // Sesión de la otra pista del mismo entrenamiento fusionado, generada
      // para el mismo día — puede no existir todavía si el otro horario no
      // se ha materializado (se generan de forma perezosa); en ese caso se
      // trata como una sesión normal, sin fusión visible.
      let filaPareja: FilaSesionPareja | null = null
      if (fila.horario_fusionado_con_id) {
        const zona = await zonaClubDe(client)
        const dia = fechaHoyEnZonaClub(zona, new Date(fila.fecha_hora)).fechaISO
        const { rows: filasPareja } = await client.query<FilaSesionPareja>(
          `select s.id, s.balones_recibidos, s.balones_recibidos_confirmado, s.balones_perdidos,
                  s.estado, e.cancha_id, s.tipo_balon, ca.nombre as cancha_nombre
             from sesiones s
             join eventos e on e.id = s.evento_id
             left join canchas ca on ca.id = e.cancha_id
            where e.horario_planificado_id = $1
              and e.fecha_hora >= $2 and e.fecha_hora < $3`,
          [fila.horario_fusionado_con_id, construirFechaHora(zona, dia, '00:00'), construirFechaHora(zona, sumarDias(dia, 1), '00:00')]
        )
        filaPareja = filasPareja[0] ?? null
      }

      return { fila, filaPareja }
    }, usuarioId),
    conTransaccion((client) => client.query<{ id: string; nombre: string }>('select * from entrenadores_activos()'), usuarioId),
  ])

  if (!sesionFila) notFound()
  const { fila: filaPrincipal, filaPareja } = sesionFila

  const sesion = {
    id: filaPrincipal.id,
    fecha_hora: filaPrincipal.fecha_hora,
    duracion_minutos: filaPrincipal.duracion_minutos,
    balones_recibidos: filaPrincipal.balones_recibidos,
    balones_recibidos_confirmado: filaPrincipal.balones_recibidos_confirmado,
    balones_perdidos: filaPrincipal.balones_perdidos,
    estado: filaPrincipal.estado,
    cancha_id: filaPrincipal.cancha_id,
    tipo_balon: filaPrincipal.tipo_balon,
    nota_horario_real: filaPrincipal.nota_horario_real,
    conflicto_aviso: filaPrincipal.conflicto_aviso,
    motivo_cancelacion: filaPrincipal.motivo_cancelacion,
    entrenador_asignado_id: filaPrincipal.entrenador_asignado_id,
    entrenador_real_id: filaPrincipal.entrenador_real_id,
    horario_planificado_id: filaPrincipal.horario_planificado_id,
    comentario_cierre_automatico: filaPrincipal.comentario_cierre_automatico,
    equipos: {
      nombre: filaPrincipal.equipo_nombre,
      tipo_liga: filaPrincipal.equipo_tipo_liga,
      entrenador_principal_id: filaPrincipal.equipo_entrenador_principal_id,
      entrenador_secundario_id: filaPrincipal.equipo_entrenador_secundario_id,
    },
    canchas: {
      nombre: filaPareja ? `${filaPrincipal.cancha_nombre} + ${filaPareja.cancha_nombre}` : filaPrincipal.cancha_nombre,
      pabellones: { nombre: filaPrincipal.pabellon_nombre, direccion: filaPrincipal.pabellon_direccion },
    },
    entrenador_real: filaPrincipal.entrenador_real_nombre ? { nombre: filaPrincipal.entrenador_real_nombre } : null,
    entrenador_asignado: filaPrincipal.entrenador_asignado_nombre ? { nombre: filaPrincipal.entrenador_asignado_nombre } : null,
    // Issue #261: id de la sesión de la otra pista del entrenamiento
    // fusionado (o null si no está fusionado, o la pareja no existe
    // todavía) — PantallaSesion/actions.ts la usan para que cancelar,
    // finalizar, reasignar y los balones actúen sobre las dos a la vez.
    sesion_pareja_id: filaPareja?.id ?? null,
  }

  const esPrincipalDelEquipo = sesion.equipos.entrenador_principal_id === usuarioId
  const esSegundoDelEquipo = sesion.equipos.entrenador_secundario_id === usuarioId
  // Bugfix #146: un entrenamiento terminado se queda como esté — ni
  // cancelar ni deshacer (PantallaSesion usa puedeCancelar para los dos).
  const puedeCancelar = (esPrincipalDelEquipo || esSegundoDelEquipo
    || sesion.entrenador_asignado_id === usuarioId || sesion.entrenador_real_id === usuarioId)
    && !entrenamientoTerminado(sesion.fecha_hora, sesion.duracion_minutos)
  const esSuya = sesion.entrenador_asignado_id === usuarioId || sesion.entrenador_real_id === usuarioId || esSegundoDelEquipo || esPrincipalDelEquipo
  if (!esSuya) redirect('/entrenador')

  // Solo pasa a "en_curso" cuando la abre quien realmente la va a llevar
  // (entrenador_real_id). Si la abre el segundo entrenador solo para
  // consultarla, no debe cambiar de estado — el principal ni se ha
  // enterado todavía. Issue #261: si está fusionada, la pareja pasa a
  // en_curso a la vez — se comportan como una única sesión.
  if (sesion.estado === 'pendiente' && usuarioId === sesion.entrenador_real_id) {
    await conTransaccion(async (client) => {
      await client.query("update sesiones set estado = 'en_curso' where id = $1", [sesion.id])
      if (filaPareja) {
        await client.query("update sesiones set estado = 'en_curso' where id = $1", [filaPareja.id])
      }
    }, usuarioId)
    sesion.estado = 'en_curso'
    if (filaPareja) filaPareja.estado = 'en_curso'
  }

  if (!sesion.balones_recibidos_confirmado && sesion.estado !== 'finalizada' && sesion.estado !== 'cancelada') {
    await conTransaccion(async (client) => {
      const { rows } = await client.query<{ disponibles: number }>(
        'select balones_disponibles_cancha($1, $2) as disponibles',
        [sesion.cancha_id, sesion.tipo_balon]
      )
      const disponibles = rows[0]?.disponibles

      if (typeof disponibles === 'number' && disponibles !== sesion.balones_recibidos) {
        await client.query('select actualizar_balones_automatico($1, $2)', [sesion.id, disponibles])
        sesion.balones_recibidos = disponibles
      }
    }, usuarioId)
  }

  // Issue #261: la pareja tiene su propio cancha_id/tipo_balon (inventario
  // por pista) — el mismo auto-ajuste se aplica por separado a su lado.
  if (
    filaPareja &&
    !filaPareja.balones_recibidos_confirmado &&
    filaPareja.estado !== 'finalizada' &&
    filaPareja.estado !== 'cancelada'
  ) {
    await conTransaccion(async (client) => {
      const { rows } = await client.query<{ disponibles: number }>(
        'select balones_disponibles_cancha($1, $2) as disponibles',
        [filaPareja!.cancha_id, filaPareja!.tipo_balon]
      )
      const disponiblesPareja = rows[0]?.disponibles

      if (typeof disponiblesPareja === 'number' && disponiblesPareja !== filaPareja!.balones_recibidos) {
        await client.query('select actualizar_balones_automatico($1, $2)', [filaPareja!.id, disponiblesPareja])
        filaPareja!.balones_recibidos = disponiblesPareja
      }
    }, usuarioId)
  }

  // Balones combinados (issue #261): el total de las dos pistas es lo que
  // ve y ajusta el entrenador — balones_recibidos/perdidos de la sesión
  // principal siguen siendo los que absorben los deltas +1/-1 (ver
  // actions.ts), ya con el auto-ajuste anterior aplicado a cada lado.
  sesion.balones_recibidos = (sesion.balones_recibidos ?? 0) + (filaPareja?.balones_recibidos ?? 0)
  sesion.balones_perdidos = (filaPrincipal.balones_perdidos ?? 0) + (filaPareja?.balones_perdidos ?? 0)

  let huecoLibre = false
  if (sesion.estado === 'cancelada') {
    const { rows } = await conTransaccion(
      (client) => client.query<{ sigue_en_conflicto: boolean }>('select sesion_sigue_en_conflicto($1) as sigue_en_conflicto', [sesion.id]),
      usuarioId
    )
    huecoLibre = !rows[0]?.sigue_en_conflicto
  }

  return (
    <PantallaSesion
      sesion={sesion}
      entrenadores={entrenadores ?? []}
      usuarioId={usuarioId}
      puedeCancelar={puedeCancelar}
      huecoLibre={huecoLibre}
    />
  )
}
