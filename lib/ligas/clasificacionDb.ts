import type { PoolClient } from 'pg'
import { edicionAbierta, obtenerParticipantes, type ParticipanteLiga } from './edicionLiga'
import {
  calcularClasificacion,
  empatesPendientes,
  sorteoValido,
  type FilaClasificacionLiga,
  type PartidoClasificacion,
  type SorteoClasificacion,
} from './clasificacion'

/**
 * Lecturas y escrituras de la clasificación de una edición (feature #832).
 * El cálculo vive en `clasificacion.ts` (puro); aquí solo se leen los
 * participantes, los partidos finalizados (los demás no cuentan: los anulados
 * y los que siguen por jugar) y los sorteos fijados. El permiso
 * (`gestionarDeportivo`) lo comprueba el llamante.
 */

export type FilaClasificacionEdicion = FilaClasificacionLiga & { nombre: string; clubNombre: string; propio: boolean }

export type ClasificacionEdicion = {
  filas: FilaClasificacionEdicion[]
  /** Partidos finalizados que cuentan en la tabla. */
  partidosJugados: number
  /** Sets de un partido de la edición (1, 3 o 5), para la leyenda. */
  setsPartido: number
}

type Resultado = { ok: true } | { ok: false; error: string }

/** Partidos finalizados de la edición, con los puntos de cada set. */
export async function obtenerPartidosFinalizados(client: PoolClient, edicionId: string): Promise<PartidoClasificacion[]> {
  const columnas = [1, 2, 3, 4, 5].flatMap((n) => [`set${n}_local`, `set${n}_visitante`]).join(', ')
  const { rows } = await client.query<Record<string, number | string | null>>(
    `select local_id, visitante_id, sets_local, sets_visitante, ${columnas}
       from liga_partidos
      where edicion_id = $1 and estado = 'finalizado' and sets_local is not null`,
    [edicionId]
  )
  return rows.map((f) => {
    const sets: PartidoClasificacion['sets'] = []
    for (const n of [1, 2, 3, 4, 5]) {
      const local = f[`set${n}_local`]
      const visitante = f[`set${n}_visitante`]
      if (typeof local !== 'number' || typeof visitante !== 'number') break
      sets.push({ local, visitante })
    }
    return {
      localId: String(f.local_id),
      visitanteId: String(f.visitante_id),
      setsLocal: Number(f.sets_local),
      setsVisitante: Number(f.sets_visitante),
      sets,
    }
  })
}

export async function obtenerSorteos(client: PoolClient, edicionId: string): Promise<SorteoClasificacion[]> {
  const { rows } = await client.query<{ orden: string[] }>('select orden from liga_sorteos where edicion_id = $1 order by created_at', [edicionId])
  return rows.map((f) => ({ orden: f.orden }))
}

function unir(filas: FilaClasificacionLiga[], participantes: ParticipanteLiga[]): FilaClasificacionEdicion[] {
  const porId = new Map(participantes.map((p) => [p.id, p]))
  return filas.map((f) => {
    const p = porId.get(f.participanteId)!
    return { ...f, nombre: p.nombre, clubNombre: p.clubNombre, propio: p.propio }
  })
}

/**
 * Clasificación de la edición, provisional tras cada jornada. Dentro de un
 * empate sin resolver el orden de las filas es el de los nombres.
 */
export async function obtenerClasificacionEdicion(
  client: PoolClient,
  edicionId: string,
  opciones: { ignorarSorteos?: boolean } = {}
): Promise<ClasificacionEdicion> {
  // En secuencia: un mismo cliente de pg no admite consultas concurrentes.
  const participantes = await obtenerParticipantes(client, edicionId)
  const partidos = await obtenerPartidosFinalizados(client, edicionId)
  const sorteosGuardados = await obtenerSorteos(client, edicionId)
  const reglas = await client.query<{ sets_partido: number }>('select sets_partido from liga_ediciones where id = $1', [edicionId])
  const sorteos = opciones.ignorarSorteos ? [] : sorteosGuardados
  // Orden de entrada estable por nombre, para que un empate sin resolver no cambie de sitio.
  const ordenados = [...participantes].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  const filas = calcularClasificacion(
    ordenados.map((p) => p.id),
    partidos,
    sorteos
  )
  return { filas: unir(filas, participantes), partidosJugados: partidos.length, setsPartido: reglas.rows[0]?.sets_partido ?? 3 }
}

/**
 * Fija el sorteo de un empate: el orden de `orden` (de primero a último) para
 * exactamente los participantes que ahora siguen empatados sin resolver.
 * Sustituye al sorteo anterior de ese mismo empate (se puede volver a sortear).
 */
export async function fijarSorteo(client: PoolClient, edicionId: string, orden: unknown): Promise<Resultado> {
  if (!Array.isArray(orden) || !orden.every((id) => typeof id === 'string')) {
    return { ok: false, error: 'El orden del sorteo no es válido.' }
  }
  const ids = orden as string[]
  if (!sorteoValido(ids)) return { ok: false, error: 'El sorteo necesita al menos dos equipos distintos.' }

  const abierta = await edicionAbierta(client, edicionId)
  if (!abierta.ok) return abierta

  // Sin sorteos guardados, para poder volver a sortear un empate que ya tiene uno.
  const { filas } = await obtenerClasificacionEdicion(client, edicionId, { ignorarSorteos: true })
  const conjunto = new Set(ids)
  const empate = empatesPendientes(filas).find(
    (grupo) => grupo.length === conjunto.size && grupo.every((f) => conjunto.has(f.participanteId))
  )
  if (!empate) return { ok: false, error: 'Ese empate ya ha cambiado. Recarga la página.' }

  // Un solo sorteo por empate: se sustituye el anterior de los mismos participantes.
  await client.query('delete from liga_sorteos where edicion_id = $1 and orden @> $2::uuid[] and orden <@ $2::uuid[]', [edicionId, ids])
  await client.query('insert into liga_sorteos (edicion_id, orden) values ($1, $2::uuid[])', [edicionId, ids])
  return { ok: true }
}
