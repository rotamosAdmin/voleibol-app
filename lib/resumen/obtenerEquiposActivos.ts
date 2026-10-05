import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'

/**
 * Nº de equipos de la temporada activa (`temporada_activa_id()`) para el
 * KPI "Equipos activos" del Resumen de Administración (issue #385, épica
 * #377) — "activo" aquí es "de la temporada actual" (así lo rotula el
 * mockup: "en la temporada actual"), no un estado propio de `equipos` (no
 * existe tal columna, ver docs/DATABASE.md). Mismo criterio admin-only que
 * el resto de `lib/resumen/*`.
 *
 * Hasta la feature #632 devolvía también `temporadaActivaId` para el "Ver
 * todos" de "Próximos partidos"; ahora ese enlace va a `/admin/partidos`.
 */
export async function obtenerEquiposActivos(
  usuarioId?: string
): Promise<{ total: number; error: string | null }> {
  if (!usuarioId) {
    return { total: 0, error: null }
  }

  const datos = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) {
      return { total: 0, error: 'Solo un administrador puede ver esto' }
    }

    const { rows } = await client.query<{ total: string }>(
      'select count(*) as total from equipos where temporada_id = temporada_activa_id()'
    )

    return {
      total: Number(rows[0]?.total ?? 0),
      error: null as string | null,
    }
  }, usuarioId)

  return { total: datos.total, error: datos.error }
}
