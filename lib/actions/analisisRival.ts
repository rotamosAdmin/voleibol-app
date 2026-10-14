'use server'

import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerFilasClasificacion } from '@/lib/competiciones/obtenerClasificaciones'
import { obtenerPartidosCalendarioPorIds } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import { calcularAnalisisRival, type AnalisisRival } from '@/lib/partidos/analisisRival'

/**
 * Feature #799: análisis del rival de un partido (`AnalisisRivalModal`),
 * para cualquier usuario con sesión — es información de la competición,
 * la misma que publica la web pública. Lo pasa cada layout a
 * `ProveedorAnalisisRival`. `null` si el partido no existe, no se ve con
 * los permisos de quien pregunta o no tiene competición sincronizada.
 */
export async function obtenerAnalisisRivalAction(partidoId: string): Promise<AnalisisRival | null> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return null

  return conTransaccion(async (client) => {
    const [partido] = await obtenerPartidosCalendarioPorIds(client, [partidoId], usuarioId)
    if (!partido?.competicionId) return null

    const filas = await obtenerFilasClasificacion(client, partido.competicionId)
    const { rows } = await client.query<{ id: string }>(
      `select id from partidos where competicion_id = $1 and estado = 'finalizado' and id <> $2`,
      [partido.competicionId, partido.id]
    )
    const partidosCompeticion = await obtenerPartidosCalendarioPorIds(client, rows.map((r) => r.id), usuarioId)
    return calcularAnalisisRival(partido, filas, partidosCompeticion)
  }, usuarioId)
}
