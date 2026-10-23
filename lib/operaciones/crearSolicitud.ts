'use server'

import { refresh } from 'next/cache'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad } from '@/lib/auth/roles'
import { puede } from '@/lib/auth/permisos'
import { ErrorDeNegocio, ERROR_SESION_CADUCADA, errorDeAccion } from '@/lib/actions/erroresBD'

// Área fija a la que cae toda solicitud (issue #335, confirmado con el
// usuario: una única área para todas — el admin reasigna después vía
// reasignarOperacion() si no es la correcta, igual que con cualquier otra
// operación). No es un select como el área de una tarea
// (app/admin/operaciones/OperacionesExplorer.tsx): aquí quien solicita no
// ve ni decide el área interna del club.
const AREA_POR_DEFECTO = 'Dirección Técnica'

export type ResultadoCrearSolicitud = { ok: true } | { ok: false; error: string }

// Catálogo de partidos.estado (docs/schema.sql, partidos_estado_check) desde
// los que tiene sentido pedir un aplazamiento — no desde uno ya resuelto
// (solicitud_aplazamiento/aplazado), finalizado ni cancelado.
const ESTADOS_PARTIDO_CON_APLAZAMIENTO_DISPONIBLE = ['pendiente_programacion', 'confirmado']

/**
 * Crea una operación de tipo 'solicitud' (issue #335, Fase 4 del análisis
 * #239) — tercer tipo con escritura propia en "operaciones", tras
 * incidencia (#332) y tarea (#334). Solo entrenador o tutor puede
 * solicitar (confirmado con el usuario: el análisis #239 no lo definía) —
 * mismo criterio de comprobación explícita en código que el resto de
 * escrituras de "operaciones" (docs/DATABASE.md), reforzado por la policy
 * de INSERT de la migración 1789980185769. Fire-and-forget: quien solicita
 * no tiene pantalla de seguimiento propia (igual que "Reportar incidencia"
 * hoy) — resolverla es cosa del admin desde /admin/operaciones,
 * reutilizando actualizarEstadoOperacion() tal cual preveía su comentario.
 * Compartida entre app/entrenador/solicitud/nueva y
 * app/familia/solicitud/nueva.
 *
 * `partidoId` (issue #347, Fase 5 del análisis #239): origen "partido" —
 * además de la operación, mueve `partidos.estado` a
 * 'solicitud_aplazamiento' en la misma transacción. Desde la feature #587
 * pueden pedirlo los mismos entrenadores que pueden reasignarlo (asignado,
 * quien lo lleva ahora, principal o segundo del equipo), y solo desde un
 * estado que todavía no tiene ya una gestión de aplazamiento en curso o
 * cerrada.
 */
export async function crearSolicitud(
  descripcion: string,
  partidoId?: string | null
): Promise<ResultadoCrearSolicitud> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }

  const texto = descripcion.trim()
  if (!texto) return { ok: false, error: 'Describe la solicitud.' }

  const identidad = await obtenerIdentidad(usuarioId)
  if (!puede(identidad, 'accederEntrenador') && !puede(identidad, 'accederFamilia')) {
    return { ok: false, error: 'Solo un entrenador o un tutor puede enviar una solicitud.' }
  }

  try {
    await conTransaccion(async (client) => {
      if (partidoId) {
        // Feature #587: los mismos que pueden reasignarlo (reasignar_partido()).
        const { rows } = await client.query<{ puede: boolean; estado: string }>(
          `select (p.entrenador_id = $2 or p.entrenador_real_id = $2
                   or eq.entrenador_principal_id = $2 or eq.entrenador_secundario_id = $2) as puede,
                  p.estado
             from partidos p
             join eventos e on e.id = p.evento_id
             join equipos eq on eq.id = e.equipo_id
            where p.id = $1`,
          [partidoId, usuarioId]
        )
        const partido = rows[0]
        if (!partido || !partido.puede) {
          throw new ErrorDeNegocio('No tienes permiso para solicitar el aplazamiento de este partido.')
        }
        if (!ESTADOS_PARTIDO_CON_APLAZAMIENTO_DISPONIBLE.includes(partido.estado)) {
          throw new ErrorDeNegocio('Este partido ya no admite una solicitud de aplazamiento.')
        }

        await client.query('update partidos set estado = $1 where id = $2', ['solicitud_aplazamiento', partidoId])
      }

      await client.query(
        `insert into operaciones (tipo, area_responsable, descripcion, creador_id, partido_id)
         values ('solicitud', $1, $2, $3, $4)`,
        [AREA_POR_DEFECTO, texto, usuarioId, partidoId ?? null]
      )
    }, usuarioId)
    refresh()
    return { ok: true }
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido enviar la solicitud')
  }
}
