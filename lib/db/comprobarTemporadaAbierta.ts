import type { PoolClient } from 'pg'

/**
 * Issue #361 ("histórico inmutable"): comprobación de escritura en código,
 * mismo criterio que el resto de `lib/db/` (sin RLS real) y mismo patrón que
 * `errorCanchaNoDisponible` — bloquea cualquier alta/edición sobre un equipo
 * cuya temporada esté cerrada. Reutilizable desde cualquier acción que
 * escriba sobre `equipos`, `equipo_deportistas`, `horarios_planificados`,
 * `eventos`/`partidos`/`sesiones` o `competiciones`, todas colgadas de
 * `equipo_id`.
 *
 * Devuelve el mensaje de error si la temporada del equipo está cerrada, o
 * null si se puede escribir con normalidad.
 */
export async function errorTemporadaCerrada(client: PoolClient, equipoId: string): Promise<string | null> {
  const { rows } = await client.query<{ nombre: string; cerrada: boolean }>(
    `select t.nombre, t.cerrada
       from temporadas t
       join equipos e on e.temporada_id = t.id
      where e.id = $1`,
    [equipoId]
  )

  const fila = rows[0]
  if (!fila) return 'El equipo seleccionado no existe.'
  if (fila.cerrada) {
    return `La temporada "${fila.nombre}" está cerrada — no se pueden hacer cambios en sus equipos, horarios, partidos ni competiciones.`
  }
  return null
}

/** Misma comprobación que `errorTemporadaCerrada`, a partir del id de la propia temporada en vez del de un equipo. */
export async function errorTemporadaCerradaPorId(client: PoolClient, temporadaId: string): Promise<string | null> {
  const { rows } = await client.query<{ nombre: string; cerrada: boolean }>(
    'select nombre, cerrada from temporadas where id = $1',
    [temporadaId]
  )

  const fila = rows[0]
  if (!fila) return 'La temporada seleccionada no existe.'
  if (fila.cerrada) {
    return `La temporada "${fila.nombre}" está cerrada — no se pueden hacer cambios en sus equipos, horarios, partidos ni competiciones.`
  }
  return null
}
