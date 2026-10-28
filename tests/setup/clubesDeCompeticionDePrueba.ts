import { randomUUID } from 'node:crypto'
import { conTransaccionPropietario } from './conTransaccionPropietario'
import type { registroDeLimpieza } from './limpiezaDatosPrueba'

/** De dónde sale el id de club del proveedor: lo que trae la sincronización de una competición. */
export type OrigenClubDeCompeticion = 'clasificacion' | 'partido_competicion'

/**
 * Techdebt #1039: la carga perezosa de un escudo solo admite clubes que la
 * sincronización ya ha traído. Esto siembra, en una competición nueva del
 * proveedor (`fmvb`/`rfevb`), una fila de clasificación o un partido de la
 * competición con esos ids de club, y registra la competición y su equipo
 * para borrarlos (las filas cuelgan de la competición en cascada).
 */
export async function sembrarClubesDeCompeticion(
  limpieza: ReturnType<typeof registroDeLimpieza>,
  proveedorCode: string,
  clubIdsExternos: string[],
  origen: OrigenClubDeCompeticion = 'clasificacion'
): Promise<void> {
  const equipoId = limpieza.equipo(randomUUID())
  await conTransaccionPropietario(async (client) => {
    await client.query('insert into equipos (id, nombre) values ($1, $2)', [equipoId, `Equipo de prueba ${equipoId}`])
    const { rows } = await client.query<{ id: string }>(
      `insert into competiciones (equipo_id, proveedor_id, external_id, temporada_externa)
       select $1, id, $2, '2025-2026' from proveedores_competicion where code = $3
       returning id`,
      [equipoId, `grp-${randomUUID()}`, proveedorCode]
    )
    const competicionId = limpieza.competicion(rows[0].id)
    for (const clubId of clubIdsExternos) {
      if (origen === 'clasificacion') {
        await client.query(`insert into clasificaciones (competicion_id, equipo_nombre, club_id_externo) values ($1, 'Club de prueba', $2)`, [
          competicionId,
          clubId,
        ])
      } else {
        await client.query(
          `insert into partidos_competicion (competicion_id, external_id, fecha_hora, local_nombre, visitante_nombre, visitante_club_id_externo, estado)
           values ($1, $2, now(), 'Local de prueba', 'Visitante de prueba', $3, 'finalizado')`,
          [competicionId, `p-${randomUUID()}`, clubId]
        )
      }
    }
  })
}
