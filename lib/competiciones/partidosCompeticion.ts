import type { PoolClient } from 'pg'
import { setsParaGanar, type SetsPorPartido } from './reglasCompeticion'
import type { PartidoCompeticionDTO } from './proveedores/CompetitionProvider'

/**
 * Feature #868: guarda en `partidos_competicion` todos los partidos del grupo
 * que da el proveedor (`getCompetitionMatches`), no solo los de nuestro
 * equipo. Se llama en cada sincronización de la competición: el resultado de
 * un partido pasa de «vs» a marcador en cuanto el organizador lo publica.
 */

/**
 * Mismo criterio que el acta irregular de los partidos propios (#769): un
 * partido «finalizado» sin ganador se guarda como no finalizado y sin
 * marcador. Sin número fijo de sets (amistosos) no se valida.
 */
export function corregirActaIrregularCompeticion(partido: PartidoCompeticionDTO, setsPorPartido: SetsPorPartido): PartidoCompeticionDTO {
  const necesarios = setsParaGanar(setsPorPartido)
  if (necesarios === null || partido.estado !== 'finalizado') return partido
  if (partido.setsLocal == null || partido.setsVisitante == null) return partido
  if (Math.max(partido.setsLocal, partido.setsVisitante) >= necesarios) return partido
  const { setsLocal: _setsLocal, setsVisitante: _setsVisitante, detalleSets: _detalleSets, ...sinMarcador } = partido
  return { ...sinMarcador, estado: 'confirmado' }
}

export async function guardarPartidosCompeticion(
  client: PoolClient,
  competicionId: string,
  partidos: PartidoCompeticionDTO[],
  setsPorPartido: SetsPorPartido
): Promise<void> {
  // Un fallo transitorio del proveedor (grupo sin partidos) no vacía lo guardado.
  if (partidos.length === 0) return

  const corregidos = partidos.map((p) => corregirActaIrregularCompeticion(p, setsPorPartido))
  for (const p of corregidos) {
    await client.query(
      `insert into partidos_competicion
         (competicion_id, external_id, jornada, fecha_hora, fecha_por_confirmar,
          local_nombre, local_club_id_externo, visitante_nombre, visitante_club_id_externo,
          estado, sets_local, sets_visitante, detalle_sets, actualizado_en)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, now())
       on conflict (competicion_id, external_id) do update set
         jornada = excluded.jornada,
         fecha_hora = excluded.fecha_hora,
         fecha_por_confirmar = excluded.fecha_por_confirmar,
         local_nombre = excluded.local_nombre,
         local_club_id_externo = excluded.local_club_id_externo,
         visitante_nombre = excluded.visitante_nombre,
         visitante_club_id_externo = excluded.visitante_club_id_externo,
         estado = excluded.estado,
         sets_local = excluded.sets_local,
         sets_visitante = excluded.sets_visitante,
         detalle_sets = excluded.detalle_sets,
         actualizado_en = now()`,
      [
        competicionId,
        p.externalId,
        p.jornada,
        p.fechaHoraISO,
        p.fechaPorConfirmar,
        p.localNombre,
        p.localClubIdExterno,
        p.visitanteNombre,
        p.visitanteClubIdExterno,
        p.estado,
        p.setsLocal ?? null,
        p.setsVisitante ?? null,
        p.detalleSets && p.detalleSets.length > 0 ? JSON.stringify(p.detalleSets) : null,
      ]
    )
  }

  // El proveedor puede reemplazar un partido por otro (external_id distinto,
  // como en #483): el antiguo ya no se devuelve y no debe quedar duplicado.
  await client.query('delete from partidos_competicion where competicion_id = $1 and not (external_id = any($2::text[]))', [
    competicionId,
    corregidos.map((p) => p.externalId),
  ])
}
