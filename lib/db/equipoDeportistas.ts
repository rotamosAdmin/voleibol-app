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
 * Un deportista tiene un único equipo por temporada (feature #638): la
 * convocatoria puntual a un partido de otro equipo no es una segunda alta
 * (feature #630). Comprobación en código, no en SQL — la base de datos solo
 * impide dos altas activas en el mismo equipo
 * (`equipo_deportistas_una_alta_activa`).
 *
 * Bloquea la fila de la persona (`for update`) para que dos altas
 * simultáneas del mismo deportista no pasen ambas la comprobación. Devuelve
 * el mensaje de error, o null si puede darse de alta en `equipoId`.
 */
export async function errorYaTieneEquipoEnTemporada(
  client: PoolClient,
  personaId: string,
  equipoId: string
): Promise<string | null> {
  await client.query('select 1 from personas where id = $1 for update', [personaId])
  const { rows } = await client.query<{ equipo_nombre: string; temporada_nombre: string }>(
    `select e.nombre as equipo_nombre, t.nombre as temporada_nombre
       from equipo_deportistas ed
       join equipos e on e.id = ed.equipo_id
       join temporadas t on t.id = e.temporada_id
      where ed.persona_id = $1
        and ed.fecha_baja is null
        and e.temporada_id = (select temporada_id from equipos where id = $2)`,
    [personaId, equipoId]
  )
  const fila = rows[0]
  if (!fila) return null
  return `Ya tiene equipo en la temporada "${fila.temporada_nombre}" (${fila.equipo_nombre}): un deportista solo puede estar de alta en un equipo por temporada.`
}

/**
 * Alta de un deportista en un equipo con su dorsal y posiciones, en la
 * transacción de quien llama (que ya ha comprobado permiso y temporada
 * abierta). Lanza un error si ya tiene equipo en esa temporada
 * (`errorYaTieneEquipoEnTemporada`). Devuelve el id de la fila de
 * `equipo_deportistas`.
 */
export async function darDeAltaEnEquipo(
  client: PoolClient,
  personaId: string,
  equipoId: string,
  dorsalCamiseta: number | null,
  posiciones: PosicionAsignada[]
): Promise<string> {
  const errorEquipo = await errorYaTieneEquipoEnTemporada(client, personaId, equipoId)
  if (errorEquipo) throw new Error(errorEquipo)

  const { rows } = await client.query<{ id: string }>(
    'insert into equipo_deportistas (persona_id, equipo_id, dorsal_camiseta) values ($1, $2, $3) returning id',
    [personaId, equipoId, dorsalCamiseta]
  )
  await reemplazarPosicionesDeportista(client, rows[0].id, posiciones)
  return rows[0].id
}
