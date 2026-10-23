import type { PoolClient } from 'pg'
import { etiquetaCapitania, type Capitania } from '@/lib/capitaniaEquipo'
import { ErrorDeNegocio } from '@/lib/actions/erroresBD'
import { errorDorsal } from '@/lib/dorsalCamiseta'

export type PosicionAsignada = { posicion: string; esPrincipal: boolean }

export type FilaPosicionDeportista = { equipo_deportista_id: string; posicion: string; es_principal: boolean }

/** Posiciones de varias altas en equipo (`equipo_deportistas.id`), de una vez. */
export async function obtenerPosicionesDeAltas(client: PoolClient, equipoDeportistaIds: string[]): Promise<FilaPosicionDeportista[]> {
  if (equipoDeportistaIds.length === 0) return []
  const { rows } = await client.query<FilaPosicionDeportista>(
    'select equipo_deportista_id, posicion, es_principal from equipo_deportista_posiciones where equipo_deportista_id = any($1::uuid[])',
    [equipoDeportistaIds]
  )
  return rows
}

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
 * Mensaje de error si el cargo de capitanía ya lo tiene otra alta activa del
 * equipo (feature #640), o null si está libre. La base de datos lo garantiza
 * igualmente (`equipo_deportistas_una_capitania_activa`); esto solo da un
 * mensaje legible.
 */
export async function errorCapitaniaOcupada(
  client: PoolClient,
  equipoId: string,
  capitania: Capitania
): Promise<string | null> {
  const { rows } = await client.query<{ nombre: string; genero: string | null; equipo_nombre: string }>(
    `select p.nombre, e.genero, e.nombre as equipo_nombre
       from equipo_deportistas ed
       join personas p on p.id = ed.persona_id
       join equipos e on e.id = ed.equipo_id
      where ed.equipo_id = $1 and ed.capitania = $2 and ed.fecha_baja is null`,
    [equipoId, capitania]
  )
  const fila = rows[0]
  if (!fila) return null
  return `"${fila.equipo_nombre}" ya tiene ${etiquetaCapitania(capitania, fila.genero).toLowerCase()}: ${fila.nombre}.`
}

/**
 * Asigna (o quita, con `null`) la capitanía de un alta en equipo (feature
 * #640). Si otra alta activa del mismo equipo ya tenía ese cargo, se le
 * quita antes — el cargo se transfiere, no da error. En la transacción de
 * quien llama, que ya ha comprobado permiso y temporada abierta.
 */
export async function asignarCapitania(client: PoolClient, equipoDeportistaId: string, capitania: Capitania | null) {
  if (capitania) {
    await client.query(
      `update equipo_deportistas
          set capitania = null
        where equipo_id = (select equipo_id from equipo_deportistas where id = $1)
          and capitania = $2
          and fecha_baja is null
          and id <> $1`,
      [equipoDeportistaId, capitania]
    )
  }
  await client.query('update equipo_deportistas set capitania = $1 where id = $2', [capitania, equipoDeportistaId])
}

/**
 * Alta de un deportista en un equipo con su dorsal, posiciones y, si se
 * indica, capitanía, en la transacción de quien llama (que ya ha comprobado
 * permiso y temporada abierta). Lanza un error si el dorsal está fuera de
 * rango (`errorDorsal`), si ya tiene equipo en esa
 * temporada (`errorYaTieneEquipoEnTemporada`) o si el cargo de capitanía ya
 * está ocupado (`errorCapitaniaOcupada` — en un alta no se transfiere).
 * Devuelve el id de la fila de `equipo_deportistas`.
 */
export async function darDeAltaEnEquipo(
  client: PoolClient,
  personaId: string,
  equipoId: string,
  dorsalCamiseta: number | null,
  posiciones: PosicionAsignada[],
  capitania: Capitania | null = null
): Promise<string> {
  const errorDeDorsal = errorDorsal(dorsalCamiseta)
  if (errorDeDorsal) throw new ErrorDeNegocio(errorDeDorsal)

  const errorEquipo = await errorYaTieneEquipoEnTemporada(client, personaId, equipoId)
  if (errorEquipo) throw new ErrorDeNegocio(errorEquipo)

  if (capitania) {
    const errorCapitania = await errorCapitaniaOcupada(client, equipoId, capitania)
    if (errorCapitania) throw new ErrorDeNegocio(errorCapitania)
  }

  const { rows } = await client.query<{ id: string }>(
    'insert into equipo_deportistas (persona_id, equipo_id, dorsal_camiseta, capitania) values ($1, $2, $3, $4) returning id',
    [personaId, equipoId, dorsalCamiseta, capitania]
  )
  await reemplazarPosicionesDeportista(client, rows[0].id, posiciones)
  return rows[0].id
}
