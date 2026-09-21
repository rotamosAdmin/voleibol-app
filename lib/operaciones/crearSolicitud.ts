'use server'

import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad, tieneRol } from '@/lib/auth/roles'

// Área fija a la que cae toda solicitud (issue #335, confirmado con el
// usuario: una única área para todas — el admin reasigna después vía
// reasignarOperacion() si no es la correcta, igual que con cualquier otra
// operación). No es un select como el área de una tarea
// (app/admin/operaciones/OperacionesExplorer.tsx): aquí quien solicita no
// ve ni decide el área interna del club.
const AREA_POR_DEFECTO = 'Dirección Técnica'

export type ResultadoCrearSolicitud = { ok: true } | { ok: false; error: string }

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
 */
export async function crearSolicitud(descripcion: string): Promise<ResultadoCrearSolicitud> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  const texto = descripcion.trim()
  if (!texto) return { ok: false, error: 'Describe la solicitud.' }

  const identidad = await obtenerIdentidad(usuarioId)
  if (!tieneRol(identidad, 'entrenador') && !tieneRol(identidad, 'tutor')) {
    return { ok: false, error: 'Solo un entrenador o un tutor puede enviar una solicitud.' }
  }

  try {
    await conTransaccion(async (client) => {
      await client.query(
        `insert into operaciones (tipo, area_responsable, descripcion, creador_id)
         values ('solicitud', $1, $2, $3)`,
        [AREA_POR_DEFECTO, texto, usuarioId]
      )
    }, usuarioId)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido enviar la solicitud: ' + (error as Error).message }
  }
}
