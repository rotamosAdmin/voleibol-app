import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { etiquetaCompeticion } from './etiquetaCompeticion'
import type { DesgloseClasificacion } from './proveedores/CompetitionProvider'
import { COLUMNAS_DESGLOSE_CLASIFICACION, desgloseDeFilaBD, type DesgloseClasificacionBD } from './desgloseClasificacion'
import { marcarResultadosManuales } from './filaRivalClasificacion'
import { sqlOrdenCompeticiones } from './reglasCompeticion'

export type FilaClasificacion = DesgloseClasificacion & {
  equipoNombre: string
  equipoId: string | null
  posicion: number | null
  puntos: number | null
  partidosJugados: number | null
  partidosGanados: number | null
  partidosPerdidos: number | null
  /** Issue #477: id de club del proveedor externo, para el escudo (`/api/escudos/[proveedor]/[clubIdExterno]`). `null` sin proveedor con id de club (ManualAdapter/CSVAdapter). */
  clubIdExterno: string | null
  /** `proveedores_competicion.code` de la competición (issue #505) — junto a `clubIdExterno`, resuelve qué proveedor de escudo consultar. `null` si `clubIdExterno` también lo es. */
  proveedorCode: string | null
  /** Feature #799: a esta fila le falta sumar al menos un resultado añadido a mano (`partidos.resultado_manual`): asterisco. Opcional (`datos.json` anterior). */
  faltaResultadoManual?: boolean
}

export type ClasificacionDeEquipo = {
  equipoId: string
  competicionId: string
  competicionEtiqueta: string
  filas: FilaClasificacion[]
}

/**
 * Clasificación de una o varias competiciones enlazadas a `equipoIds`
 * (issue #363) — compartida por `/entrenador/partido`, `/deportista` y
 * `/familia`, mismo patrón que `lib/calendario/obtenerSemanaEntrenamientos.tsx`
 * (compartida por Deportista/Familia). Dos consultas:
 * `competiciones` por equipo y `clasificaciones` por competición, ordenada
 * por posición. Un equipo sin competición enlazada, o una competición sin
 * clasificación sincronizada todavía, simplemente no genera entrada — el
 * llamante decide qué `EmptyState` mostrar. Las de cada equipo van en
 * `sqlOrdenCompeticiones` (vigentes primero): las vistas de un equipo
 * muestran la primera y la pestaña Clasificación de Partidos, todas.
 */
export async function obtenerClasificaciones(equipoIds: string[], usuarioId: string): Promise<ClasificacionDeEquipo[]> {
  if (equipoIds.length === 0) return []

  return conTransaccion(async (client) => {
    const { rows: competiciones } = await client.query<{
      id: string
      equipo_id: string
      nombre: string | null
      categoria: string | null
      genero: string | null
      division: string | null
      grupo: string | null
      tipo_competicion: string | null
      proveedor_code: string | null
    }>(
      `select c.id, c.equipo_id, c.nombre, c.categoria, c.genero, c.division, c.grupo, c.tipo_competicion, pc.code as proveedor_code
         from competiciones c
         join proveedores_competicion pc on pc.id = c.proveedor_id
        where c.equipo_id = any($1::uuid[])
        order by ${sqlOrdenCompeticiones('c')}`,
      [equipoIds]
    )
    if (competiciones.length === 0) return []

    const idsCompeticiones = competiciones.map((c) => c.id)
    const { rows: clasificaciones } = await client.query<
      DesgloseClasificacionBD & {
      competicion_id: string
      equipo_nombre: string
      equipo_id: string | null
      posicion: number | null
      puntos: number | null
      partidos_jugados: number | null
      partidos_ganados: number | null
      partidos_perdidos: number | null
      club_id_externo: string | null
    }>(
      `select competicion_id, equipo_nombre, equipo_id, posicion, puntos, partidos_jugados, partidos_ganados, partidos_perdidos, club_id_externo,
              ${COLUMNAS_DESGLOSE_CLASIFICACION}
         from clasificaciones
        where competicion_id = any($1::uuid[])
        order by competicion_id, posicion`,
      [idsCompeticiones]
    )

    const manuales = await partidosConResultadoManual(client, idsCompeticiones)

    return competiciones
      .map((c): ClasificacionDeEquipo => ({
        equipoId: c.equipo_id,
        competicionId: c.id,
        competicionEtiqueta: etiquetaCompeticion({ ...c, tipoCompeticion: c.tipo_competicion }),
        filas: marcarResultadosManuales(
          clasificaciones
            .filter((f) => f.competicion_id === c.id)
            .map((f) => ({
              equipoNombre: f.equipo_nombre,
              equipoId: f.equipo_id,
              posicion: f.posicion,
              puntos: f.puntos,
              partidosJugados: f.partidos_jugados,
              partidosGanados: f.partidos_ganados,
              partidosPerdidos: f.partidos_perdidos,
              ...desgloseDeFilaBD(f),
              clubIdExterno: f.club_id_externo,
              proveedorCode: c.proveedor_code,
            })),
          manuales.filter((m) => m.competicionId === c.id)
        ),
      }))
      .filter((c) => c.filas.length > 0)
  }, usuarioId)
}

/**
 * Clasificación de UNA competición (feature #754, detalle de una
 * competición en Temporadas, que la carga al abrirse en vez de traer la de
 * todas con la página). Mismo orden y mismas filas que `obtenerClasificaciones`;
 * el permiso lo comprueba quien llama.
 */
export async function obtenerFilasClasificacion(client: PoolClient, competicionId: string): Promise<FilaClasificacion[]> {
  const { rows } = await client.query<
    DesgloseClasificacionBD & {
    equipo_nombre: string
    equipo_id: string | null
    posicion: number | null
    puntos: number | null
    partidos_jugados: number | null
    partidos_ganados: number | null
    partidos_perdidos: number | null
    club_id_externo: string | null
    proveedor_code: string
  }>(
    `select cl.equipo_nombre, cl.equipo_id, cl.posicion, cl.puntos, cl.partidos_jugados, cl.partidos_ganados,
            cl.partidos_perdidos, cl.club_id_externo, pc.code as proveedor_code,
            ${COLUMNAS_DESGLOSE_CLASIFICACION}
       from clasificaciones cl
       join competiciones c on c.id = cl.competicion_id
       join proveedores_competicion pc on pc.id = c.proveedor_id
      where cl.competicion_id = $1
      order by cl.posicion`,
    [competicionId]
  )
  const filas = rows.map((f) => ({
    equipoNombre: f.equipo_nombre,
    equipoId: f.equipo_id,
    posicion: f.posicion,
    puntos: f.puntos,
    partidosJugados: f.partidos_jugados,
    partidosGanados: f.partidos_ganados,
    partidosPerdidos: f.partidos_perdidos,
    ...desgloseDeFilaBD(f),
    clubIdExterno: f.club_id_externo,
    proveedorCode: f.proveedor_code,
  }))
  return marcarResultadosManuales(filas, await partidosConResultadoManual(client, [competicionId]))
}

/** Feature #799: partidos con resultado manual de estas competiciones (asterisco en su clasificación). */
async function partidosConResultadoManual(
  client: PoolClient,
  competicionIds: string[]
): Promise<{ competicionId: string; rival: string; rivalClubIdExterno: string | null }[]> {
  const { rows } = await client.query<{ competicion_id: string; rival: string; rival_club_id_externo: string | null }>(
    `select competicion_id, rival, rival_club_id_externo
       from partidos
      where competicion_id = any($1::uuid[]) and resultado_manual`,
    [competicionIds]
  )
  return rows.map((r) => ({ competicionId: r.competicion_id, rival: r.rival, rivalClubIdExterno: r.rival_club_id_externo }))
}
