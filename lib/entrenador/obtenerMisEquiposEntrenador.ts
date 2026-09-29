import { conTransaccion } from '@/lib/db/conTransaccion'

export type EquipoConDetalleEntrenador = {
  id: string
  nombre: string
  categoria: string | null
  genero: string | null
  tipoLiga: string | null
  deportistasActivos: number
}

/**
 * Equipos donde el usuario es entrenador principal o secundario, con el
 * detalle que necesita la tarjeta "Mis equipos" del Dashboard (issue #508,
 * `getCoachTeams`): categoría/género/tipo de liga y tamaño del roster activo
 * (`equipo_deportistas.fecha_baja is null`). Distinta de
 * `obtenerEquiposEntrenador` (`lib/entrenador/gestionarMensajeEquipo.ts`,
 * `{id, nombre}`, usada por el selector de comunicados) para no ensanchar su
 * tipo de retorno y arriesgar a sus llamantes ya existentes.
 */
export async function obtenerMisEquiposEntrenador(usuarioId: string): Promise<EquipoConDetalleEntrenador[]> {
  return conTransaccion(async (client) => {
    const { rows } = await client.query<{
      id: string
      nombre: string
      categoria: string | null
      genero: string | null
      tipo_liga: string | null
      deportistas_activos: string
    }>(
      `select eq.id, eq.nombre, eq.categoria, eq.genero, eq.tipo_liga,
              count(ed.id) filter (where ed.fecha_baja is null) as deportistas_activos
         from equipos eq
         left join equipo_deportistas ed on ed.equipo_id = eq.id
        where eq.entrenador_principal_id = $1 or eq.entrenador_secundario_id = $1
        group by eq.id
        order by eq.nombre`,
      [usuarioId]
    )
    return rows.map((r) => ({
      id: r.id,
      nombre: r.nombre,
      categoria: r.categoria,
      genero: r.genero,
      tipoLiga: r.tipo_liga,
      deportistasActivos: Number(r.deportistas_activos),
    }))
  }, usuarioId)
}
