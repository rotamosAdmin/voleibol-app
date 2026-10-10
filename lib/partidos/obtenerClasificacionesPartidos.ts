import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerClasificaciones, type ClasificacionDeEquipo } from '@/lib/competiciones/obtenerClasificaciones'

export type ClasificacionesPartidos = {
  clasificaciones: ClasificacionDeEquipo[]
  /** Equipos consultados, con su nombre (selector y rótulo de cada clasificación). */
  equipos: { id: string; nombre: string }[]
}

/**
 * Clasificaciones del módulo Partidos (feature #704): las de las
 * competiciones de los equipos de la temporada activa — todos (Admin,
 * `entrenadorId` null; quien llama ya exige `gestionarDeportivo`) o solo
 * los que entrena como principal o segundo (Entrenador).
 */
export async function obtenerClasificacionesPartidos(usuarioId: string, entrenadorId: string | null): Promise<ClasificacionesPartidos> {
  const equipos = await conTransaccion(async (client) => {
    const { rows } = await client.query<{ id: string; nombre: string }>(
      entrenadorId
        ? `select id, nombre from equipos
            where temporada_id = temporada_activa_id()
              and (entrenador_principal_id = $1 or entrenador_secundario_id = $1)`
        : 'select id, nombre from equipos where temporada_id = temporada_activa_id()',
      entrenadorId ? [entrenadorId] : []
    )
    return rows
  }, usuarioId)

  const clasificaciones = await obtenerClasificaciones(
    equipos.map((e) => e.id),
    usuarioId
  )
  return { clasificaciones, equipos }
}
