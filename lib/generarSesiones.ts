import type { PoolClient } from 'pg'
import { conTransaccion, fueraDeLecturasAgrupadas } from './db/conTransaccion'
import { fechaHoyEnZonaClub, construirFechaHora, sumarDias } from './zonaHoraria'
import { obtenerZonaClub, zonaClubDe } from './club'

import { tipoBalonDeEquipo } from './clasificacionEquipos'
import { notificarIncidencia } from './notificarIncidencia'
import { diaSemanaDe } from '@/lib/zonaHoraria'

type FilaSesionHoy = {
  id: string
  fecha_hora: string
  duracion_minutos: number | null
  balones_recibidos: number | null
  balones_perdidos: number | null
  estado: string
  motivo_cancelacion: string | null
  horario_planificado_id: string | null
  // Issue #261: fusionado_con_id del horario_planificado de esta sesión (si
  // tiene uno, issue #259) — permite a app/entrenador/page.tsx agrupar las
  // dos sesiones de un par fusionado en una única tarjeta.
  horario_fusionado_con_id: string | null
  // Feature #827: equipo con el que comparte este entrenamiento, si lo comparte.
  horario_compartido_con_equipo: string | null
  entrenador_asignado_id: string | null
  entrenador_real_id: string | null
  equipo_nombre: string
  equipo_entrenador_principal_id: string | null
  equipo_entrenador_secundario_id: string | null
  equipo_tipo_liga: string | null
  cancha_nombre: string | null
  pabellon_nombre: string | null
  entrenador_asignado_nombre: string | null
  entrenador_real_nombre: string | null
}

// Reconstruye la misma forma anidada que devolvía PostgREST (equipos/canchas
// como relaciones embebidas), para no tener que tocar app/entrenador/page.tsx
// (fuera de alcance de la techdebt #171, mismo criterio que el resto de
// páginas de listado ya migradas).
function reformatearSesion(fila: FilaSesionHoy) {
  return {
    id: fila.id,
    fecha_hora: fila.fecha_hora,
    duracion_minutos: fila.duracion_minutos,
    balones_recibidos: fila.balones_recibidos,
    balones_perdidos: fila.balones_perdidos,
    estado: fila.estado,
    motivo_cancelacion: fila.motivo_cancelacion,
    horario_planificado_id: fila.horario_planificado_id,
    horario_fusionado_con_id: fila.horario_fusionado_con_id,
    horario_compartido_con_equipo: fila.horario_compartido_con_equipo,
    entrenador_asignado_id: fila.entrenador_asignado_id,
    entrenador_real_id: fila.entrenador_real_id,
    equipos: {
      nombre: fila.equipo_nombre,
      entrenador_principal_id: fila.equipo_entrenador_principal_id,
      entrenador_secundario_id: fila.equipo_entrenador_secundario_id,
      tipo_liga: fila.equipo_tipo_liga,
    },
    canchas: {
      nombre: fila.cancha_nombre,
      pabellones: { nombre: fila.pabellon_nombre },
    },
    entrenador_asignado: fila.entrenador_asignado_nombre ? { nombre: fila.entrenador_asignado_nombre } : null,
    entrenador_real: fila.entrenador_real_nombre ? { nombre: fila.entrenador_real_nombre } : null,
  }
}

export type ResultadoMaterializacion = {
  eventoId: string
  sesionId: string
  sesionRecienInsertada: boolean
  estado: 'pendiente' | 'cancelada'
}

/**
 * Materializa (evento + sesión) una ocurrencia concreta de un horario
 * recurrente para una fecha cualquiera — pasado, hoy o futura dentro de la
 * ventana de 6 semanas de "Próximo entrenamiento"/"Mi semana" (issue #540,
 * sub-issue de la análisis #458). Extraída de `asegurarSesionesDeHoy`, que
 * ahora la reutiliza para "hoy"; misma lógica de idempotencia (se apoya en
 * `eventos_horario_fecha_unica`/`sesiones_evento_id_unica`) y de respeto a
 * una cancelación pendiente en `horarios_ocurrencias_canceladas`.
 *
 * Devuelve `null` si `horarioPlanificadoId` no aplica a `fecha` (día de la
 * semana distinto, fuera de vigencia, o temporada cerrada — issue #361,
 * "histórico inmutable") — el llamante decide cómo comunicarlo.
 *
 * Debe llamarse dentro de la misma transacción en la que se vaya a escribir
 * lo que dependa del `eventoId` resultante (p. ej.
 * `registrarRespuestaAsistenciaDeportista`), de ahí que reciba el `client`
 * en vez de abrir su propia transacción.
 */
export async function materializarOcurrencia(
  client: PoolClient,
  horarioPlanificadoId: string,
  fecha: string
): Promise<ResultadoMaterializacion | null> {
  const diaSemana = diaSemanaDe(fecha)

  const { rows: horarioRows } = await client.query<{
    id: string
    equipo_id: string
    cancha_id: string
    hora_inicio: string
    duracion_minutos: number | null
    entrenador_habitual_id: string
    tipo_liga: string | null
  }>(
    `select h.id, h.equipo_id, h.cancha_id, h.hora_inicio, h.duracion_minutos, h.entrenador_habitual_id, eq.tipo_liga
     from horarios_planificados h
     join equipos eq on eq.id = h.equipo_id
     join temporadas tmp on tmp.id = eq.temporada_id
     where h.id = $1
       and h.dia_semana = $2
       and h.vigente_desde <= $3
       and (h.vigente_hasta is null or h.vigente_hasta >= $3)
       and tmp.cerrada = false`,
    [horarioPlanificadoId, diaSemana, fecha]
  )
  const horario = horarioRows[0]
  if (!horario) return null

  const { rows: cancelacionRows } = await client.query<{ motivo: string }>(
    `select motivo from horarios_ocurrencias_canceladas where fecha = $1 and horario_planificado_id = $2`,
    [fecha, horario.id]
  )
  const motivoCancelacion = cancelacionRows[0]?.motivo ?? null

  const tipoBalon = tipoBalonDeEquipo(horario.tipo_liga)
  const fechaHoraSesion = construirFechaHora(await zonaClubDe(client), fecha, horario.hora_inicio.slice(0, 5))

  let balonesRecibidos = 0
  const estado: 'pendiente' | 'cancelada' = motivoCancelacion ? 'cancelada' : 'pendiente'
  if (!motivoCancelacion) {
    const { rows: disponiblesRows } = await client.query<{ disponibles: number }>(
      'select balones_disponibles_cancha($1, $2) as disponibles',
      [horario.cancha_id, tipoBalon]
    )
    balonesRecibidos = disponiblesRows[0]?.disponibles ?? 0
  }

  const estadoEvento = motivoCancelacion ? 'cancelado' : 'pendiente'
  const { rows: eventoInsertado } = await client.query<{ id: string }>(
    `insert into eventos (
       horario_planificado_id, equipo_id, cancha_id, fecha_hora, duracion_minutos, estado, motivo_cancelacion
     ) values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (horario_planificado_id, fecha_hora) do nothing
     returning id`,
    [horario.id, horario.equipo_id, horario.cancha_id, fechaHoraSesion, horario.duracion_minutos, estadoEvento, motivoCancelacion]
  )
  let eventoId = eventoInsertado[0]?.id
  if (!eventoId) {
    const { rows: eventoExistente } = await client.query<{ id: string }>(
      `select id from eventos where horario_planificado_id = $1 and fecha_hora = $2`,
      [horario.id, fechaHoraSesion]
    )
    eventoId = eventoExistente[0].id
  }

  const { rows: sesionInsertada } = await client.query<{ id: string }>(
    `insert into sesiones (
       evento_id, entrenador_asignado_id, entrenador_real_id,
       tipo_balon, balones_recibidos, estado
     ) values ($1, $2, $2, $3, $4, $5)
     on conflict (evento_id) do nothing
     returning id`,
    [eventoId, horario.entrenador_habitual_id, tipoBalon, balonesRecibidos, estado]
  )
  const sesionRecienInsertada = Boolean(sesionInsertada[0])
  let sesionId = sesionInsertada[0]?.id
  if (!sesionId) {
    const { rows: sesionExistente } = await client.query<{ id: string }>(`select id from sesiones where evento_id = $1`, [eventoId])
    sesionId = sesionExistente[0].id
  }

  // Una vez materializada la ocurrencia (cancelada o no), el override ya no
  // es la fuente de verdad — se retira para no dejar bookkeeping duplicado.
  if (motivoCancelacion) {
    await client.query(`delete from horarios_ocurrencias_canceladas where fecha = $1 and horario_planificado_id = $2`, [
      fecha,
      horario.id,
    ])
  }

  return { eventoId, sesionId, sesionRecienInsertada, estado }
}

/**
 * Comprueba los horarios planificados de HOY para este entrenador y, si
 * todavía no existe una sesión generada para alguno de ellos, la crea —
 * calculando el tipo de balón correcto (V4000 o V5000) según el tipo de
 * liga del equipo. Si la ocurrencia de hoy tenía una cancelación pendiente
 * (creada desde el cuadrante para una fecha que en su momento era futura,
 * ver `horarios_ocurrencias_canceladas`), la sesión nace directamente en
 * estado 'cancelada', con el motivo ya guardado, y el override se retira
 * (la sesión real pasa a ser la fuente de verdad).
 * Es seguro llamarla en cada visita: si la sesión ya existe, no duplica
 * nada (se apoya en el índice único de la base de datos).
 *
 * Devuelve las sesiones de hoy para este entrenador, incluidas las
 * canceladas mientras el hueco siga libre (para poder deshacerlas) —
 * excluye solo las que ya han sido "tomadas" por otro entrenamiento en la
 * misma cancha y horario.
 */
export async function asegurarSesionesDeHoy(usuarioId: string) {
  // Escribe y avisa por email de lo que acaba de escribir: necesita su propia
  // transacción, ya confirmada, también desde una página que agrupa sus
  // lecturas (`conLecturasAgrupadas`, techdebt #899).
  return fueraDeLecturasAgrupadas(() => materializarSesionesDeHoy(usuarioId))
}

async function materializarSesionesDeHoy(usuarioId: string) {
  const zona = await obtenerZonaClub()
  const { fechaISO, diaSemana } = fechaHoyEnZonaClub(zona)

  const { sesiones, incidenciasParaNotificar } = await conTransaccion(async (client) => {
    // Issue #361 ("histórico inmutable"): un horario de un equipo cuya
    // temporada está cerrada no genera sesión, aunque conserve
    // vigente_desde/vigente_hasta abiertos — a diferencia del resto de
    // puntos de escritura de este documento, esto no es una acción del
    // usuario que pueda devolver un error, así que se filtra en silencio.
    const { rows: horarios } = await client.query<{ id: string }>(
      `select h.id
       from horarios_planificados h
       join equipos eq on eq.id = h.equipo_id
       join temporadas tmp on tmp.id = eq.temporada_id
       where h.entrenador_habitual_id = $1
         and h.dia_semana = $2
         and h.vigente_desde <= $3
         and (h.vigente_hasta is null or h.vigente_hasta >= $3)
         and tmp.cerrada = false`,
      [usuarioId, diaSemana, fechaISO]
    )

    let incidenciasParaNotificar: string[] = []

    if (horarios.length > 0) {
      const idsInsertados: string[] = []
      for (const horario of horarios) {
        const resultado = await materializarOcurrencia(client, horario.id, fechaISO)
        if (resultado?.sesionRecienInsertada) idsInsertados.push(resultado.sesionId)
      }

      // Si al generarse alguna de estas sesiones el trigger de la base de
      // datos ha detectado un solapamiento con otra ya existente (p. ej. un
      // entrenamiento puntual creado antes de que este horario se generara),
      // avisa al gestor de material por email — igual que al reportar una
      // incidencia manualmente.
      if (idsInsertados.length > 0) {
        const { rows: incidenciasConflicto } = await client.query<{ id: string }>(
          `select id from incidencias where sesion_id = any($1::uuid[]) and tipo = 'conflicto_horario'`,
          [idsInsertados]
        )
        incidenciasParaNotificar = incidenciasConflicto.map((i) => i.id)
      }
    }

    const { rows: sesionesDeHoy } = await client.query<FilaSesionHoy>(
      `select
         s.id, e.fecha_hora, e.duracion_minutos, s.balones_recibidos, s.balones_perdidos, s.estado, e.motivo_cancelacion,
         e.horario_planificado_id, h.fusionado_con_id as horario_fusionado_con_id,
         eqc.nombre as horario_compartido_con_equipo,
         s.entrenador_asignado_id, s.entrenador_real_id,
         eq.nombre as equipo_nombre, eq.entrenador_principal_id as equipo_entrenador_principal_id,
         eq.entrenador_secundario_id as equipo_entrenador_secundario_id, eq.tipo_liga as equipo_tipo_liga,
         ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre,
         pasp.nombre as entrenador_asignado_nombre, prep.nombre as entrenador_real_nombre
       from sesiones s
       join eventos e on e.id = s.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = pabellon_efectivo(e.cancha_id, e.pabellon_id)
       left join horarios_planificados h on h.id = e.horario_planificado_id
       left join horarios_planificados hc on hc.id = h.compartido_con_id
       left join equipos eqc on eqc.id = hc.equipo_id
       left join usuarios pasu on pasu.id = s.entrenador_asignado_id
       left join personas pasp on pasp.id = pasu.persona_id
       left join usuarios preu on preu.id = s.entrenador_real_id
       left join personas prep on prep.id = preu.persona_id
       where (s.entrenador_asignado_id = $1 or s.entrenador_real_id = $1)
         and e.fecha_hora >= $2 and e.fecha_hora < $3
       order by e.fecha_hora`,
      [usuarioId, construirFechaHora(zona, fechaISO, '00:00'), construirFechaHora(zona, sumarDias(fechaISO, 1), '00:00')]
    )

    // Las canceladas de hoy se mantienen visibles (con opción de deshacer)
    // mientras nadie más haya ocupado ya el hueco — ver issue #4.
    const canceladas = sesionesDeHoy.filter((s) => s.estado === 'cancelada')
    const huecoLibrePorSesion = new Map<string, boolean>()
    for (const s of canceladas) {
      const { rows } = await client.query<{ sigue: boolean }>('select sesion_sigue_en_conflicto($1) as sigue', [
        s.id,
      ])
      huecoLibrePorSesion.set(s.id, !rows[0]?.sigue)
    }

    const sesiones = sesionesDeHoy
      .filter((s) => s.estado !== 'cancelada' || huecoLibrePorSesion.get(s.id))
      .map(reformatearSesion)

    return { sesiones, incidenciasParaNotificar }
  }, usuarioId)

  for (const incidenciaId of incidenciasParaNotificar) {
    try {
      await notificarIncidencia(incidenciaId)
    } catch {
      // No bloquea la carga de la pantalla del entrenador si el email falla
    }
  }

  return sesiones
}
