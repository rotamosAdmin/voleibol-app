import type { PoolClient } from 'pg'
import { asignarPabellonPartidoSincronizado, obtenerPabellonesParaCasar } from '@/lib/partidos/ocupacionPartido'
import type { EstadoPartido } from '@/lib/estadosPartido'
import type { FixtureDTO, ResultadoDTO } from './proveedores/CompetitionProvider'
import { crearAlertasActaIrregular } from './actaIrregular'

/** Altas y cambios de los partidos que devuelve el proveedor, en la transacción de la sincronización. */
export async function guardarFixtures(client: PoolClient, competicion: { id: string; equipo_id: string }, fixtures: FixtureDTO[]): Promise<void> {
  const competicionId = competicion.id
  // Feature #841: un partido local en un pabellón del club ocupa su
  // cancha; el lugar del proveedor se casa con los pabellones del club.
  const pabellonesClub = await obtenerPabellonesParaCasar(client)
  for (const fixture of fixtures) {
    const { rows: existentes } = await client.query<{ id: string; evento_id: string }>(
      'select id, evento_id from partidos where competicion_id = $1 and external_id = $2',
      [competicionId, fixture.externalId]
    )
    const existente = existentes[0]

    if (existente) {
      await client.query('update eventos set fecha_hora = $1 where id = $2', [
        fixture.fechaHoraISO,
        existente.evento_id,
      ])
      await client.query(
        'update partidos set rival = $1, es_local = $2, jornada = $3, lugar = $4, club_id_externo = $5, rival_club_id_externo = $6, fecha_por_confirmar = $7 where id = $8',
        [fixture.rival, fixture.esLocal, fixture.jornada, fixture.lugar, fixture.clubIdExterno, fixture.rivalClubIdExterno, fixture.fechaPorConfirmar ?? false, existente.id]
      )
      await asignarPabellonPartidoSincronizado(client, existente.id, fixture.esLocal, fixture.lugar, pabellonesClub)
    } else {
      const { rows: eventoRows } = await client.query<{ id: string }>(
        `insert into eventos (tipo, equipo_id, fecha_hora, estado)
         values ('partido', $1, $2, 'pendiente')
         returning id`,
        [competicion.equipo_id, fixture.fechaHoraISO]
      )
      const { rows: partidoRows } = await client.query<{ id: string }>(
        `insert into partidos (evento_id, rival, es_local, jornada, lugar, competicion_id, external_id, origen, club_id_externo, rival_club_id_externo, fecha_por_confirmar)
         values ($1, $2, $3, $4, $5, $6, $7, 'sincronizado', $8, $9, $10)
         returning id`,
        [
          eventoRows[0].id,
          fixture.rival,
          fixture.esLocal,
          fixture.jornada,
          fixture.lugar,
          competicionId,
          fixture.externalId,
          fixture.clubIdExterno,
          fixture.rivalClubIdExterno,
          fixture.fechaPorConfirmar ?? false,
        ]
      )
      await asignarPabellonPartidoSincronizado(client, partidoRows[0].id, fixture.esLocal, fixture.lugar, pabellonesClub)
    }
  }
}

/**
 * Borra los partidos sincronizados cuyo `external_id` ya no devuelve el
 * proveedor y devuelve cuántos eran.
 */
export async function borrarPartidosObsoletos(
  client: PoolClient,
  competicionId: string,
  fixtures: FixtureDTO[],
  resultados: ResultadoDTO[]
): Promise<number> {
  // Issue #483: si el proveedor reemplaza un partido por otro nuevo
  // (external_id distinto) al corregir o reprogramar el
  // enfrentamiento — visto en Producción con FMVB —, la fila antigua
  // deja de aparecer en `fixtures`/`resultados` pero nunca se
  // borraba: quedaba como duplicado con datos obsoletos (rival y/o
  // estado ya superados) junto a la fila nueva y correcta, y ni
  // siquiera una resincronización posterior lo corregía. Cada
  // sincronización borra ahora los partidos ya sincronizados de esta
  // competición cuyo external_id ya no está entre los que el
  // proveedor devuelve ahora mismo (unión de fixtures/resultados:
  // CSVAdapter solo pone en `resultados` los partidos jugados, así
  // que por sí solo no basta como "todo lo vigente"). Se salta por
  // completo si esa unión sale vacía: es más probable un fallo
  // transitorio del proveedor que una competición real sin partidos,
  // y no interesa borrar todo lo sincronizado hasta ahora por eso.
  const externalIdsVigentes = [
    ...new Set([...fixtures.map((f) => f.externalId), ...resultados.map((r) => r.externalId)]),
  ]
  let partidosEliminados = 0
  if (externalIdsVigentes.length > 0) {
    const resultadoBorrado = await client.query(
      `delete from eventos using partidos
         where partidos.evento_id = eventos.id
           and partidos.competicion_id = $1
           and partidos.origen = 'sincronizado'
           and not (partidos.external_id = any($2::text[]))`,
      [competicionId, externalIdsVigentes]
    )
    partidosEliminados = resultadoBorrado.rowCount ?? 0
  }
  return partidosEliminados
}

/**
 * Feature #1022: el organizador pide el resultado oficial de un partido con
 * resultado manual. Quita la marca y el marcador puesto a mano, y el partido
 * vuelve a «Confirmado» para que `aplicarResultados` le dé lo que publique la
 * federación como a cualquier otro. Va en la transacción de la sincronización:
 * si falla, el resultado manual se conserva.
 */
export async function liberarResultadoManual(client: PoolClient, competicionId: string, partidoId: string): Promise<void> {
  await client.query(
    `update partidos set
       estado = 'confirmado', resultado_manual = false,
       sets_favor = null, sets_contra = null,
       set1_favor = null, set1_contra = null, set2_favor = null, set2_contra = null,
       set3_favor = null, set3_contra = null, set4_favor = null, set4_contra = null,
       set5_favor = null, set5_contra = null
     where id = $1 and competicion_id = $2 and resultado_manual`,
    [partidoId, competicionId]
  )
}

/** Estado, marcador y puntos de cada set de los resultados del proveedor; devuelve los que se han aplicado (sin los resultados manuales protegidos). */
export async function aplicarResultados(client: PoolClient, competicionId: string, resultados: ResultadoDTO[]): Promise<ResultadoDTO[]> {
  // Issue #391: cada sincronización recalcula y aplica el estado que
  // devuelve el proveedor para cada partido (no solo 'finalizado') —
  // no hace falta backfill de los partidos ya cargados, su estado se
  // corrige solo en la siguiente sincronización.
  // Feature #799 / #1022: un resultado puesto a mano no se pisa nunca
  // aquí, ni con un marcador que parezca válido (el acta de la federación
  // puede estar mal, y por eso se puso a mano): solo lo libera el
  // organizador para ese partido (`liberarResultadoManual`).
  const { rows: filasManuales } = await client.query<{ external_id: string }>(
    'select external_id from partidos where competicion_id = $1 and resultado_manual and external_id is not null',
    [competicionId]
  )
  const externalIdsProtegidos = new Set(filasManuales.map((f) => f.external_id))
  const resultadosAplicables = resultados.filter((r) => !externalIdsProtegidos.has(r.externalId))

  const externalIdsPorEstado = new Map<EstadoPartido, string[]>()
  for (const r of resultadosAplicables) {
    const lista = externalIdsPorEstado.get(r.estado) ?? []
    lista.push(r.externalId)
    externalIdsPorEstado.set(r.estado, lista)
  }
  for (const [estado, externalIds] of externalIdsPorEstado) {
    await client.query(
      `update partidos set estado = $1 where competicion_id = $2 and external_id = any($3::text[])`,
      [estado, competicionId, externalIds]
    )
  }

  // Issue #467: marcador en sets, cuando el proveedor lo distingue
  // (FMVBAdapter) — por partido, a diferencia del bloque de estado de
  // arriba, porque el marcador varía partido a partido. Issue #488:
  // junto al marcador, los puntos de cada set (`r.detalleSets`, mismo
  // orden/perspectiva) en las 5 parejas de columnas fijas de
  // `partidos` — `null` en las que no aplican (set no jugado, o
  // proveedor sin este desglose).
  for (const r of resultadosAplicables) {
    if (r.setsFavor == null && r.setsContra == null) continue
    const sets = r.detalleSets ?? []
    await client.query(
      `update partidos set
         sets_favor = $1, sets_contra = $2,
         set1_favor = $3, set1_contra = $4,
         set2_favor = $5, set2_contra = $6,
         set3_favor = $7, set3_contra = $8,
         set4_favor = $9, set4_contra = $10,
         set5_favor = $11, set5_contra = $12
       where competicion_id = $13 and external_id = $14`,
      [
        r.setsFavor,
        r.setsContra,
        sets[0]?.favor ?? null,
        sets[0]?.contra ?? null,
        sets[1]?.favor ?? null,
        sets[1]?.contra ?? null,
        sets[2]?.favor ?? null,
        sets[2]?.contra ?? null,
        sets[3]?.favor ?? null,
        sets[3]?.contra ?? null,
        sets[4]?.favor ?? null,
        sets[4]?.contra ?? null,
        competicionId,
        r.externalId,
      ]
    )
  }
  return resultadosAplicables
}

/** Feature #877: acta de la liga del club (solo `LigaAdapter` la da). */
export async function guardarActasLiga(client: PoolClient, competicionId: string, resultadosAplicables: ResultadoDTO[]): Promise<void> {
  // Un partido que ya no está finalizado o sin acta la pierde.
  const idsConActaLiga: string[] = []
  for (const r of resultadosAplicables) {
    if (!r.acta) continue
    idsConActaLiga.push(r.externalId)
    await client.query('update partidos set acta_liga = $1::jsonb where competicion_id = $2 and external_id = $3', [
      JSON.stringify(r.acta),
      competicionId,
      r.externalId,
    ])
  }
  const idsSinActaLiga = resultadosAplicables.map((r) => r.externalId).filter((id) => !idsConActaLiga.includes(id))
  if (idsSinActaLiga.length > 0) {
    await client.query('update partidos set acta_liga = null where competicion_id = $1 and external_id = any($2::text[]) and acta_liga is not null', [
      competicionId,
      idsSinActaLiga,
    ])
  }
}

/** Partidos con acta irregular (feature #769): sin marcador ni acta, y una alerta para el organizador. */
export async function limpiarActasIrregulares(client: PoolClient, competicionId: string, externalIds: string[]): Promise<void> {
  if (externalIds.length === 0) return
  // Sin marcador, aunque una sincronización anterior hubiera guardado
  // uno — salvo un resultado manual (feature #799), que se mantiene.
  // Feature #860: tampoco acta.
  await client.query(
    `update partidos set
       acta_url = null,
       sets_favor = null, sets_contra = null,
       set1_favor = null, set1_contra = null, set2_favor = null, set2_contra = null,
       set3_favor = null, set3_contra = null, set4_favor = null, set4_contra = null,
       set5_favor = null, set5_contra = null
     where competicion_id = $1 and external_id = any($2::text[]) and not resultado_manual`,
    [competicionId, externalIds]
  )
  await crearAlertasActaIrregular(client, competicionId, externalIds)
}
