import type { PoolClient } from 'pg'
import { notificarConflictoResuelto, notificarIncidencia } from '@/lib/notificarIncidencia'
import { enSegundoPlano } from '@/lib/segundoPlano'

export type ConflictosPartidoTransaccion = {
  /** Incidencias `conflicto_horario` de partido abiertas en esta transacción. */
  abiertas: string[]
  /** Incidencias `conflicto_horario` de partido (ya existentes) resueltas en esta transacción. */
  resueltas: string[]
}

/**
 * Incidencias de solape de partidos (feature #587) que los triggers de
 * `partidos`/`eventos`/`equipos` han abierto o resuelto dentro de la
 * transacción de `client` — `recalcular_conflicto_partido()` en SQL no
 * puede enviar emails, así que el código que muta un partido las recoge
 * aquí y avisa tras el COMMIT con `notificarConflictosPartido`.
 *
 * Se identifican por `now()`, que en Postgres es la hora de inicio de la
 * transacción: es lo que ponen `operaciones.fecha_hora` (DEFAULT) y
 * `resuelta_en` (`registrar_resolucion_incidencia()`). Llamar justo antes
 * de terminar la transacción, después de todas las mutaciones. Una abierta
 * y resuelta dentro de la misma transacción no se notifica.
 */
export async function conflictosPartidoDeEstaTransaccion(client: PoolClient): Promise<ConflictosPartidoTransaccion> {
  const { rows } = await client.query<{ id: string; estado: string }>(
    `select i.id, o.estado
       from incidencias i
       join operaciones o on o.id = i.operacion_id
      where o.partido_id is not null
        and i.tipo = 'conflicto_horario'
        and (
          (o.estado = 'abierta' and o.fecha_hora = now())
          or (o.estado = 'resuelta' and o.resuelta_en = now() and o.fecha_hora <> now())
        )`
  )
  return {
    abiertas: rows.filter((f) => f.estado === 'abierta').map((f) => f.id),
    resueltas: rows.filter((f) => f.estado === 'resuelta').map((f) => f.id),
  }
}

/** Envía tras la respuesta (`enSegundoPlano`) los emails de conflicto nuevo / resuelto — mismo criterio que los de entrenamientos. */
export function notificarConflictosPartido(conflictos: ConflictosPartidoTransaccion | null | undefined): void {
  if (!conflictos) return
  for (const id of conflictos.abiertas) enSegundoPlano('conflicto de partido', () => notificarIncidencia(id))
  for (const id of conflictos.resueltas) enSegundoPlano('conflicto de partido resuelto', () => notificarConflictoResuelto(id))
}
