import type { PoolClient } from 'pg'
import type { ClasificacionDTO } from './proveedores/CompetitionProvider'
import { buscarFilaEquipo, hayJornadasDisputadas } from './filaRivalClasificacion'

/**
 * Issue #477: si el proveedor distingue id de club (FMVBAdapter), prevalece
 * sobre la comparación por nombre — más fiable ante cualquier variación de
 * formato (tildes, mayúsculas, sufijos). ManualAdapter/CSVAdapter, sin id
 * de club, siguen resolviéndose por nombre como hasta ahora.
 */
function esFilaPropia(fila: ClasificacionDTO, nombreEquipoPropio: string | undefined): boolean {
  return fila.esEquipoPropio || (!!nombreEquipoPropio && fila.equipoNombre.trim().toLowerCase() === nombreEquipoPropio)
}

function posicionValida(posicion: number | null | undefined): number | null {
  return posicion != null && posicion > 0 ? posicion : null
}

/**
 * Feature #799: posición con la que nuestro equipo y el rival llegan a cada
 * partido. Se actualiza solo en los partidos que aún no han empezado, así
 * que, una vez empieza, queda la de la última sincronización anterior (la
 * clasificación se reescribe entera y no guarda histórico). Sin jornadas
 * disputadas, sin posición.
 */
export async function guardarPosicionesAlComenzar(
  client: PoolClient,
  competicionId: string,
  clasificacion: ClasificacionDTO[],
  equipoId: string
): Promise<void> {
  const { rows: partidos } = await client.query<{ id: string; rival: string; rival_club_id_externo: string | null }>(
    `select p.id, p.rival, p.rival_club_id_externo
       from partidos p
       join eventos e on e.id = p.evento_id
      where p.competicion_id = $1 and e.fecha_hora > now()`,
    [competicionId]
  )
  if (partidos.length === 0) return

  const conJornadas = hayJornadasDisputadas(clasificacion)
  let posicionPropia: number | null = null
  if (conJornadas) {
    const { rows: equipoRows } = await client.query<{ nombre: string }>('select nombre from equipos where id = $1', [equipoId])
    const nombreEquipoPropio = equipoRows[0]?.nombre.trim().toLowerCase()
    posicionPropia = posicionValida(clasificacion.find((f) => esFilaPropia(f, nombreEquipoPropio))?.posicion)
  }
  for (const partido of partidos) {
    const posicionRival = conJornadas
      ? posicionValida(buscarFilaEquipo(clasificacion, partido.rival, partido.rival_club_id_externo)?.posicion)
      : null
    await client.query('update partidos set posicion_propia = $1, posicion_rival = $2 where id = $3', [
      posicionPropia,
      posicionRival,
      partido.id,
    ])
  }
}

/** Clasificación del proveedor, reescrita entera; la fila del equipo del club queda enlazada a su equipo. */
export async function guardarClasificacion(
  client: PoolClient,
  competicion: { id: string; equipo_id: string },
  clasificacion: ClasificacionDTO[]
): Promise<void> {
  const competicionId = competicion.id
  await client.query('delete from clasificaciones where competicion_id = $1', [competicionId])
  if (clasificacion.length > 0) {
    const { rows: equipoRows } = await client.query<{ nombre: string }>('select nombre from equipos where id = $1', [
      competicion.equipo_id,
    ])
    const nombreEquipoPropio = equipoRows[0]?.nombre.trim().toLowerCase()
    for (const fila of clasificacion) {
      const equipoIdPropio = esFilaPropia(fila, nombreEquipoPropio) ? competicion.equipo_id : null
      await client.query(
        `insert into clasificaciones
           (competicion_id, equipo_nombre, equipo_id, posicion, puntos, partidos_jugados, partidos_ganados, partidos_perdidos, club_id_externo,
            partidos_ganados_3, partidos_ganados_2, partidos_perdidos_1, partidos_perdidos_0,
            sets_favor, sets_contra, puntos_favor, puntos_contra)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
        [
          competicionId,
          fila.equipoNombre,
          equipoIdPropio,
          fila.posicion,
          fila.puntos,
          fila.partidosJugados,
          fila.partidosGanados,
          fila.partidosPerdidos,
          fila.clubIdExterno,
          // Feature #742: solo FMVB/RFEVB dan el desglose.
          fila.partidosGanados3 ?? null,
          fila.partidosGanados2 ?? null,
          fila.partidosPerdidos1 ?? null,
          fila.partidosPerdidos0 ?? null,
          fila.setsFavor ?? null,
          fila.setsContra ?? null,
          fila.puntosFavor ?? null,
          fila.puntosContra ?? null,
        ]
      )
    }
  }
}

/** Marca la competición como sincronizada y deja constancia en el historial. */
export async function marcarSincronizada(
  client: PoolClient,
  competicion: { id: string; proveedor_id: string },
  detalle: { partidos: number; clasificados: number; eliminados: number }
): Promise<void> {
  const competicionId = competicion.id
  await client.query(
    `update competiciones
       set estado_sync = 'sincronizado', ultima_sincronizacion_en = now(), ultimo_error = null, updated_at = now()
     where id = $1`,
    [competicionId]
  )
  await client.query(
    `insert into historial_sincronizaciones_competicion (competicion_id, proveedor_id, resultado, detalle)
     values ($1, $2, 'exito', $3)`,
    [
      competicionId,
      competicion.proveedor_id,
      `${detalle.partidos} partido(s), ${detalle.clasificados} clasificado(s)` +
        (detalle.eliminados > 0 ? `, ${detalle.eliminados} obsoleto(s) eliminado(s)` : ''),
    ]
  )
}
