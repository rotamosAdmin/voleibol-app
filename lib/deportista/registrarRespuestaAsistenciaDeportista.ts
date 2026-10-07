import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { materializarOcurrencia } from '@/lib/generarSesiones'
import { notificarIncidencia } from '@/lib/notificarIncidencia'

export type EstadoAsistenciaDeportista = 'pendiente' | 'confirmado' | 'rechazado'

export type RespuestaAsistenciaDeportista = {
  id: string
  eventoId: string
  estado: EstadoAsistenciaDeportista
  motivo: string | null
  respondidoEn: string
}

export type ResultadoRespuestaAsistencia =
  | { ok: true; respuesta: RespuestaAsistenciaDeportista }
  | { ok: false; error: string }

/**
 * A qué evento responde el deportista: uno ya materializado (`eventoId`
 * directo), o una ocurrencia futura de un horario recurrente que todavía no
 * tiene fila en `eventos` (issue #540, sub-issue del análisis #458) —
 * `horarioPlanificadoId`+`fecha` se materializa (evento + sesión) en la
 * misma transacción, justo antes de escribir `asistencias_evento`.
 */
export type ObjetivoAsistencia = { eventoId: string } | { horarioPlanificadoId: string; fecha: string }

/**
 * Registra o actualiza la respuesta de asistencia de un deportista a un
 * evento (entrenamiento o partido) — issue #432 (`setAttendanceResponse`).
 * Un único `INSERT ... ON CONFLICT` sobre la unicidad ya existente
 * `(evento_id, deportista_id)` (issue #431) cubre alta y actualización con la
 * misma función, sin duplicar la comprobación de pertenencia al equipo.
 *
 * `asistencias_evento` tiene RLS deny-all (issue #431, mismo criterio que
 * `competiciones`/`clasificaciones` de la #356): la única barrera de
 * permisos real es esta comprobación en código — el evento debe pertenecer
 * a un equipo donde el propio llamante (`usuarioId`) tiene alta activa
 * como deportista. Desde la feature #579, `deportista_id` referencia
 * `personas(id)` (un deportista sin cuenta también tiene asistencia), así que
 * se guarda la persona del llamante y su cuenta en `respondido_por`.
 *
 * Feature #580: con `personaDeportistaId`, el llamante responde por esa
 * persona — él mismo, o un hijo vinculado a su familia (`familia_tutores` →
 * `familiares_deportista`, mismo JOIN que `obtenerHijosFamilia`), de
 * cualquier edad y tenga o no cuenta propia. `respondido_por` guarda
 * entonces la cuenta del tutor, no la del hijo: así queda registrado quién
 * respondió. La pertenencia al equipo se comprueba siempre sobre la persona
 * por la que se responde, no sobre el tutor.
 */
export async function registrarRespuestaAsistenciaDeportista(
  usuarioId: string,
  objetivo: ObjetivoAsistencia,
  estado: EstadoAsistenciaDeportista,
  motivo: string | null = null,
  personaDeportistaId: string | null = null
): Promise<ResultadoRespuestaAsistencia> {
  const { resultado, incidenciaParaNotificar } = await conTransaccion(async (client) => {
    let eventoId: string
    let incidenciaParaNotificar: string | null = null

    const personaId = await resolverPersonaQueResponde(client, usuarioId, personaDeportistaId)
    if (!personaId) {
      return { resultado: { ok: false as const, error: 'No puedes responder por este deportista' }, incidenciaParaNotificar: null }
    }

    if ('eventoId' in objetivo) {
      eventoId = objetivo.eventoId
    } else {
      // La pertenencia al equipo se comprueba ANTES de materializar (contra
      // el equipo_id del propio horario_planificado, issue #540): sin este
      // orden, cualquier deportista autenticado podría forzar la
      // materialización (evento + sesión reales) de la ocurrencia de un
      // equipo ajeno con solo conocer su horarioPlanificadoId, aunque la
      // respuesta de asistencia se fuese a rechazar igualmente después.
      const { rows: horarioRows } = await client.query<{ equipo_id: string }>(
        `select equipo_id from horarios_planificados where id = $1`,
        [objetivo.horarioPlanificadoId]
      )
      const equipoId = horarioRows[0]?.equipo_id
      if (!equipoId || !(await perteneceAlEquipo(client, equipoId, personaId))) {
        return { resultado: { ok: false as const, error: 'No perteneces al equipo de este evento' }, incidenciaParaNotificar: null }
      }

      const materializado = await materializarOcurrencia(client, objetivo.horarioPlanificadoId, objetivo.fecha)
      if (!materializado) {
        return { resultado: { ok: false as const, error: 'Este entrenamiento ya no está disponible' }, incidenciaParaNotificar: null }
      }
      if (materializado.estado === 'cancelada') {
        return { resultado: { ok: false as const, error: 'Este entrenamiento está cancelado' }, incidenciaParaNotificar: null }
      }
      eventoId = materializado.eventoId

      // Si al materializar el trigger de conflicto de horario ha creado una
      // incidencia (mismo trigger que ya dispara asegurarSesionesDeHoy),
      // avisa al gestor de material por email — mismo criterio ahí.
      if (materializado.sesionRecienInsertada) {
        const { rows: incidenciaConflicto } = await client.query<{ id: string }>(
          `select id from incidencias where sesion_id = $1 and tipo = 'conflicto_horario'`,
          [materializado.sesionId]
        )
        incidenciaParaNotificar = incidenciaConflicto[0]?.id ?? null
      }
    }

    // Feature #630: también responde quien está convocada puntualmente a
    // un partido de otro equipo (fila en `convocatorias_partido`).
    const { rows: autorizacion } = await client.query(
      `select 1
         from eventos e
        where e.id = $1
          and (exists (select 1 from equipo_deportistas ej
                        where ej.equipo_id = e.equipo_id and ej.persona_id = $2 and ej.fecha_baja is null)
               or exists (select 1 from partidos p
                            join convocatorias_partido cp on cp.partido_id = p.id
                           where p.evento_id = e.id and cp.deportista_id = $2))`,
      [eventoId, personaId]
    )
    if (autorizacion.length === 0) {
      return { resultado: { ok: false as const, error: 'No perteneces al equipo de este evento' }, incidenciaParaNotificar: null }
    }

    // Feature #546: en un partido con convocatoria generada, solo responde
    // quien está convocada — la interfaz ya deshabilita los botones, esto
    // cubre a quien se la salte.
    const { rows: fueraDeConvocatoria } = await client.query(
      `select 1
         from partidos p
        where p.evento_id = $1 and p.convocatoria_generada_en is not null
          and not exists (select 1 from convocatorias_partido cp where cp.partido_id = p.id and cp.deportista_id = $2)`,
      [eventoId, personaId]
    )
    if (fueraDeConvocatoria.length > 0) {
      return { resultado: { ok: false as const, error: 'No estás en la convocatoria de este partido' }, incidenciaParaNotificar: null }
    }

    const { rows } = await client.query(
      `insert into asistencias_evento (evento_id, deportista_id, estado, motivo, respondido_en, respondido_por)
       values ($1, $2, $3, $4, now(), $5)
       on conflict (evento_id, deportista_id)
       do update set estado = excluded.estado, motivo = excluded.motivo,
                     respondido_en = excluded.respondido_en, respondido_por = excluded.respondido_por
       returning id, evento_id, estado, motivo, respondido_en`,
      [eventoId, personaId, estado, motivo, usuarioId]
    )

    const fila = rows[0]
    return {
      resultado: {
        ok: true as const,
        respuesta: {
          id: fila.id,
          eventoId: fila.evento_id,
          estado: fila.estado,
          motivo: fila.motivo,
          respondidoEn: fila.respondido_en,
        },
      },
      incidenciaParaNotificar,
    }
  }, usuarioId)

  if (incidenciaParaNotificar) {
    try {
      await notificarIncidencia(incidenciaParaNotificar)
    } catch {
      // No bloquea el guardado de la respuesta de asistencia si el email falla
    }
  }

  return resultado
}

/**
 * Persona por la que responde el llamante (feature #580): la suya propia sin
 * `personaDeportistaId`; con él, esa persona solo si es la del llamante o un
 * hijo de su familia. `null` = no autorizado.
 */
async function resolverPersonaQueResponde(
  client: PoolClient,
  usuarioId: string,
  personaDeportistaId: string | null
): Promise<string | null> {
  if (!personaDeportistaId) {
    const { rows } = await client.query<{ persona_id: string }>(`select persona_id from usuarios where id = $1`, [usuarioId])
    return rows[0]?.persona_id ?? null
  }

  const { rows } = await client.query(
    `select 1
       from usuarios u
      where u.id = $1
        and (u.persona_id = $2
             or exists (select 1
                          from familia_tutores ft
                          join familiares_deportista fj on fj.familia_id = ft.familia_id
                         where ft.persona_id = u.persona_id and fj.persona_deportista_id = $2))`,
    [usuarioId, personaDeportistaId]
  )
  return rows.length > 0 ? personaDeportistaId : null
}

async function perteneceAlEquipo(client: PoolClient, equipoId: string, personaId: string): Promise<boolean> {
  const { rows } = await client.query(
    `select 1
       from equipo_deportistas ej
      where ej.equipo_id = $1 and ej.persona_id = $2 and ej.fecha_baja is null`,
    [equipoId, personaId]
  )
  return rows.length > 0
}
