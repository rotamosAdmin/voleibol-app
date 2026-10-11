import type { PoolClient } from 'pg'
import type { TemporadaResumen } from './datosTemporada'

/** Todas las temporadas, de la más reciente a la más antigua (selector de Temporadas, feature #749). */
export async function obtenerTemporadas(client: PoolClient): Promise<TemporadaResumen[]> {
  const { rows } = await client.query<TemporadaResumen>(
    `select id, nombre, fecha_inicio, fecha_fin, activa, cerrada
       from temporadas
      order by fecha_inicio desc, nombre`
  )
  return rows
}
