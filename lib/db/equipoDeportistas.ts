import type { PoolClient } from 'pg'

export type PosicionAsignada = { posicion: string; esPrincipal: boolean }

/**
 * Reemplaza las posiciones de un alta en equipo (`equipo_deportistas`) —
 * reemplazo completo en vez de diff: la lista es corta (como mucho las 5
 * posiciones del catálogo) y así no hace falta distinguir altas de bajas
 * de posiciones fila a fila. Compartido por la ficha del equipo
 * (`guardarDorsalYPosicionesDeportista`) y la importación de deportistas
 * por CSV (feature #637).
 */
export async function reemplazarPosicionesDeportista(
  client: PoolClient,
  equipoDeportistaId: string,
  posiciones: PosicionAsignada[]
) {
  await client.query('delete from equipo_deportista_posiciones where equipo_deportista_id = $1', [equipoDeportistaId])
  for (const p of posiciones) {
    await client.query(
      'insert into equipo_deportista_posiciones (equipo_deportista_id, posicion, es_principal) values ($1, $2, $3)',
      [equipoDeportistaId, p.posicion, p.esPrincipal]
    )
  }
}

/**
 * Alta de un deportista en un equipo con su dorsal y posiciones, en la
 * transacción de quien llama (que ya ha comprobado permiso y temporada
 * abierta). Devuelve el id de la fila de `equipo_deportistas`.
 */
export async function darDeAltaEnEquipo(
  client: PoolClient,
  personaId: string,
  equipoId: string,
  dorsalCamiseta: number | null,
  posiciones: PosicionAsignada[]
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    'insert into equipo_deportistas (persona_id, equipo_id, dorsal_camiseta) values ($1, $2, $3) returning id',
    [personaId, equipoId, dorsalCamiseta]
  )
  await reemplazarPosicionesDeportista(client, rows[0].id, posiciones)
  return rows[0].id
}
