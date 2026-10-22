import type { PoolClient } from 'pg'

/**
 * Eventos futuros sin cancelar: los que avisa el cambio de zona horaria del
 * club (Ajustes › General), porque conservan su instante y cambia la hora que
 * se ve.
 */
export async function contarEventosFuturos(client: PoolClient): Promise<number> {
  const { rows } = await client.query<{ total: number }>(
    `select count(*)::int as total from eventos where fecha_hora >= now() and estado <> 'cancelado'`
  )
  return rows[0].total
}
