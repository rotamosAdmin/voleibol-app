import type { PoolClient } from 'pg'

/*
 * «Deshacer» una cancelación solo se ofrece mientras nadie más haya ocupado
 * el hueco (issue #4).
 */

/** Si el hueco de una sesión cancelada sigue libre (`sesion_sigue_en_conflicto()`). */
export async function huecoLibreDeSesion(client: PoolClient, sesionId: string): Promise<boolean> {
  const { rows } = await client.query<{ sigue_en_conflicto: boolean }>('select sesion_sigue_en_conflicto($1) as sigue_en_conflicto', [
    sesionId,
  ])
  return !rows[0]?.sigue_en_conflicto
}

/** Si una franja de una cancha está libre (`comprobar_conflicto_horario()` sin conflictos), p. ej. una ocurrencia cancelada sin sesión. */
export async function huecoLibreEnCancha(client: PoolClient, canchaId: string | null, fechaHoraISO: string, duracionMinutos: number): Promise<boolean> {
  const { rows } = await client.query('select * from comprobar_conflicto_horario($1, $2, $3)', [canchaId, fechaHoraISO, duracionMinutos])
  return rows.length === 0
}
