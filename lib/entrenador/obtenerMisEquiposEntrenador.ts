import { conTransaccion } from '@/lib/db/conTransaccion'
import { escudoDelClubPropio } from '@/lib/competiciones/escudoDelClubPropio'
import { obtenerMiEquipoDeportista, type MiEquipoDeportista } from '@/lib/deportista/obtenerMiEquipoDeportista'

export type EquipoConDetalleEntrenador = {
  id: string
  nombre: string
  categoria: string | null
  genero: string | null
  tipoLiga: string | null
  /** `competiciones.grupo` (si hay competición enlazada), `null` si no — issue #529. */
  grupo: string | null
  /** Escudo del club (no hay escudo por equipo) — mismo origen que `obtenerMiEquipoDeportista`, issue #529. */
  escudoUrl: string | null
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
 *
 * Issue #529 (`MisEquiposEntrenador`): añade grupo y escudo con el mismo
 * criterio que `obtenerMiEquipoDeportista` — cualquier competición enlazada
 * del equipo, priorizando una con `grupo` relleno (`lateral ... limit 1`), y
 * escudo del proxy del proveedor con `clubes.escudo_url` de respaldo.
 */
export async function obtenerMisEquiposEntrenador(usuarioId: string): Promise<EquipoConDetalleEntrenador[]> {
  return conTransaccion(async (client) => {
    const { rows } = await client.query<{
      id: string
      nombre: string
      categoria: string | null
      genero: string | null
      tipo_liga: string | null
      escudo_url: string | null
      grupo: string | null
      proveedor_code: string | null
      deportistas_activos: string
    }>(
      `select eq.id, eq.nombre, eq.categoria, eq.genero, eq.tipo_liga, cl.escudo_url,
              comp.grupo, comp.proveedor_code,
              (select count(*) from equipo_deportistas ed
                where ed.equipo_id = eq.id and ed.fecha_baja is null) as deportistas_activos
         from equipos eq
         join clubes cl on cl.id = eq.club_id
         left join lateral (
           select c.grupo, pc.code as proveedor_code
             from competiciones c
             join proveedores_competicion pc on pc.id = c.proveedor_id
            where c.equipo_id = eq.id
            order by c.grupo nulls last
            limit 1
         ) comp on true
        where eq.entrenador_principal_id = $1 or eq.entrenador_secundario_id = $1
        order by eq.nombre`,
      [usuarioId]
    )
    return rows.map((r) => ({
      id: r.id,
      nombre: r.nombre,
      categoria: r.categoria,
      genero: r.genero,
      tipoLiga: r.tipo_liga,
      grupo: r.grupo,
      escudoUrl: escudoDelClubPropio(r.proveedor_code) ?? r.escudo_url,
      deportistasActivos: Number(r.deportistas_activos),
    }))
  }, usuarioId)
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Detalle de un equipo del entrenador (issue #529) — jugadoras con dorsal y
 * posición, cuerpo técnico e información, en la misma forma que
 * `obtenerMiEquipoDeportista` para reutilizar `DetalleMiEquipoModal` tal
 * cual (decisión explícita del usuario: "similar a detalleMiEquipo.png").
 * `null` si el equipo no es suyo (ni principal ni secundario): el `equipoId`
 * llega del cliente vía Server Action y `obtenerMiEquipoDeportista` no
 * comprueba propiedad por sí misma.
 */
export async function obtenerDetalleEquipoEntrenador(usuarioId: string, equipoId: string): Promise<MiEquipoDeportista | null> {
  // Un id mal formado haría fallar el cast a uuid de Postgres: se trata igual que un equipo ajeno.
  if (!UUID.test(equipoId)) return null
  const esSuyo = await conTransaccion(async (client) => {
    const { rowCount } = await client.query(
      `select 1 from equipos
        where id = $1 and (entrenador_principal_id = $2 or entrenador_secundario_id = $2)`,
      [equipoId, usuarioId]
    )
    return (rowCount ?? 0) > 0
  }, usuarioId)
  if (!esSuyo) return null
  return obtenerMiEquipoDeportista([equipoId], null, usuarioId)
}
