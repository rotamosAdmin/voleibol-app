import type { PoolClient } from 'pg'
import { casarPabellonClub, type PabellonParaCasar } from './casarPabellonClub'
import { ErrorDeNegocio } from '@/lib/actions/erroresBD'

/**
 * Feature #841: dónde juega un partido local del club. `canchaIds` a `null`
 * es el pabellón completo (lo normal); con valores, solo esas canchas.
 */
export type OcupacionPartido = { pabellonId: string; canchaIds: string[] | null }

/**
 * Guarda la ocupación de un partido en su evento:
 * - `null` (visitante): ni cancha ni pabellón.
 * - Pabellón completo (`canchaIds` a `null`): `eventos.pabellon_id`.
 * - Una sola cancha: `eventos.cancha_id`, como siempre.
 * - Varias: `eventos.pabellon_id` + una fila de `evento_canchas` por cancha
 *   (`evento_ocupa_cancha()` las lee).
 * Lanza si alguna cancha no es del pabellón indicado.
 */
export async function guardarOcupacionEvento(client: PoolClient, eventoId: string, ocupacion: OcupacionPartido | null): Promise<void> {
  await client.query('delete from evento_canchas where evento_id = $1', [eventoId])

  if (!ocupacion) {
    await client.query('update eventos set cancha_id = null, pabellon_id = null where id = $1', [eventoId])
    return
  }

  const { rows: canchasDelPabellon } = await client.query<{ id: string }>('select id from canchas where pabellon_id = $1', [ocupacion.pabellonId])
  const idsDelPabellon = new Set(canchasDelPabellon.map((c) => c.id))
  if (idsDelPabellon.size === 0) throw new ErrorDeNegocio('El pabellón elegido no tiene canchas.')

  const elegidas = ocupacion.canchaIds ? [...new Set(ocupacion.canchaIds)] : null
  if (elegidas && (elegidas.length === 0 || elegidas.some((id) => !idsDelPabellon.has(id)))) {
    throw new ErrorDeNegocio('Las canchas elegidas no son del pabellón.')
  }

  if (!elegidas) {
    await client.query('update eventos set cancha_id = null, pabellon_id = $1 where id = $2', [ocupacion.pabellonId, eventoId])
  } else if (elegidas.length === 1) {
    await client.query('update eventos set cancha_id = $1, pabellon_id = null where id = $2', [elegidas[0], eventoId])
  } else {
    await client.query('update eventos set cancha_id = null, pabellon_id = $1 where id = $2', [ocupacion.pabellonId, eventoId])
    await client.query('insert into evento_canchas (evento_id, cancha_id) select $1, unnest($2::uuid[])', [eventoId, elegidas])
  }
}

/** Pabellones del club para casar el lugar de los partidos sincronizados. */
export async function obtenerPabellonesParaCasar(client: PoolClient): Promise<PabellonParaCasar[]> {
  const { rows } = await client.query<PabellonParaCasar>(
    `select p.id, p.nombre, p.direccion
       from pabellones p
      where exists (select 1 from canchas c where c.pabellon_id = p.id)`
  )
  return rows
}

/**
 * Tras sincronizar un partido: si es local y su `lugar` casa con un pabellón
 * del club, ocupa ese pabellón completo; si no casa (o es de visitante), no
 * ocupa nada. No toca la elección hecha a mano (`partidos.canchas_manual`).
 */
export async function asignarPabellonPartidoSincronizado(
  client: PoolClient,
  partidoId: string,
  esLocal: boolean,
  lugar: string | null,
  pabellones: PabellonParaCasar[]
): Promise<void> {
  const pabellonId = esLocal ? casarPabellonClub(lugar, pabellones) : null
  await client.query(
    `update eventos e set cancha_id = null, pabellon_id = $1
       from partidos p
      where p.id = $2 and e.id = p.evento_id and not p.canchas_manual
        and e.pabellon_id is distinct from $1::uuid`,
    [pabellonId, partidoId]
  )
}

/** Ids de las canchas que ocupa un evento ahora mismo (`canchas_ocupadas_evento()`). */
async function canchasOcupadasPorEvento(client: PoolClient, eventoId: string): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>('select canchas_ocupadas_evento($1) as id', [eventoId])
  return rows.map((r) => r.id)
}

/** Ids de las canchas que ocuparía una ocupación (todas las del pabellón si es completo). */
async function canchasDeOcupacion(client: PoolClient, ocupacion: OcupacionPartido | null): Promise<string[]> {
  if (!ocupacion) return []
  if (ocupacion.canchaIds) return ocupacion.canchaIds
  const { rows } = await client.query<{ id: string }>('select id from canchas where pabellon_id = $1', [ocupacion.pabellonId])
  return rows.map((r) => r.id)
}

/**
 * Guarda la ocupación que el administrador eligió al crear o editar un
 * partido y la marca como manual (`partidos.canchas_manual`): la
 * sincronización no la pisa. Si no cambia lo que ya ocupa el partido (p. ej.
 * se edita solo el entrenador de uno sincronizado), no toca nada y sigue
 * mandando el casado automático.
 */
export async function guardarOcupacionManual(
  client: PoolClient,
  partidoId: string,
  eventoId: string,
  ocupacion: OcupacionPartido | null
): Promise<void> {
  const actuales = new Set(await canchasOcupadasPorEvento(client, eventoId))
  const nuevas = new Set(await canchasDeOcupacion(client, ocupacion))
  const igual = actuales.size === nuevas.size && [...nuevas].every((id) => actuales.has(id))
  if (igual) return

  await guardarOcupacionEvento(client, eventoId, ocupacion)
  await client.query('update partidos set canchas_manual = $1 where id = $2', [ocupacion !== null, partidoId])
}
