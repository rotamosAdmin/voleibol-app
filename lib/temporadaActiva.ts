import { conTransaccion } from '@/lib/db/conTransaccion'

/**
 * Nombre de la temporada activa del club (p. ej. "2025/2026"), para texto
 * meramente informativo (cabecera del Dashboard del Jugador, issue #433).
 * A diferencia de `obtenerEquiposActivos` (lib/resumen/), no requiere rol
 * admin: el nombre de la temporada no es un dato sensible.
 */
export async function obtenerNombreTemporadaActiva(usuarioId?: string): Promise<string | null> {
  return conTransaccion(async (client) => {
    const { rows } = await client.query<{ nombre: string }>('select nombre from temporadas where activa = true limit 1')
    return rows[0]?.nombre ?? null
  }, usuarioId)
}
