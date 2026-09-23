import { conTransaccion } from '@/lib/db/conTransaccion'

/**
 * Nº de equipos de la temporada activa (`temporada_activa_id()`) para el
 * KPI "Equipos activos" del Resumen de Administración (issue #385, épica
 * #377) — "activo" aquí es "de la temporada actual" (así lo rotula el
 * mockup: "en la temporada actual"), no un estado propio de `equipos` (no
 * existe tal columna, ver docs/DATABASE.md). Mismo criterio admin-only que
 * el resto de `lib/resumen/*`.
 *
 * También devuelve `temporadaActivaId`: el "Ver todos" de "Próximos
 * partidos" enlaza a la ficha de esa temporada (`/admin/temporadas/{id}`),
 * no al listado general — se resuelve aquí en vez de en un fichero propio
 * porque ya hacía falta `temporada_activa_id()` para el KPI.
 */
export async function obtenerEquiposActivos(
  usuarioId?: string
): Promise<{ total: number; temporadaActivaId: string | null; error: string | null }> {
  if (!usuarioId) {
    return { total: 0, temporadaActivaId: null, error: null }
  }

  const datos = await conTransaccion(async (client) => {
    const { rows: adminRows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
    if (!adminRows[0]?.es_admin) {
      return { total: 0, temporadaActivaId: null, error: 'Solo un administrador puede ver esto' }
    }

    const { rows } = await client.query<{ id: string | null; total: string }>(
      `select
         temporada_activa_id() as id,
         (select count(*) from equipos where temporada_id = temporada_activa_id()) as total`
    )

    return {
      total: Number(rows[0]?.total ?? 0),
      temporadaActivaId: rows[0]?.id ?? null,
      error: null as string | null,
    }
  }, usuarioId)

  return { total: datos.total, temporadaActivaId: datos.temporadaActivaId, error: datos.error }
}
