import type { PoolClient } from 'pg'
import { conTransaccion, conTransaccionSistema } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { conflictosPartidoDeEstaTransaccion, notificarConflictosPartido } from '@/lib/partidos/conflictosPartido'
import { asignarPabellonPartidoSincronizado, obtenerPabellonesParaCasar } from '@/lib/partidos/ocupacionPartido'
import type { EstadoPartido } from '@/lib/estadosPartido'
import type {
  ClasificacionDTO,
  CompeticionCatalogoDTO,
  CompetitionProvider,
  CompetitionRef,
  FixtureDTO,
} from './proveedores/CompetitionProvider'
import { guardarEscudosQueFaltan } from './escudosGuardados'
import { corregirActaIrregular, crearAlertasActaIrregular, esActaIrregular } from './actaIrregular'
import { guardarActas, obtenerActasPendientes } from './actasPartidos'
import { guardarPartidosCompeticion } from './partidosCompeticion'
import { competicionTerminada, errorCompeticionTerminada, type SetsPorPartido } from './reglasCompeticion'
import { obtenerZonaClub } from '@/lib/club'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { buscarFilaEquipo, hayJornadasDisputadas } from './filaRivalClasificacion'

// Feature #583: la sincronización corre en nombre del admin que la lanza o,
// desde el cron, por el camino de sistema.
type EjecutorTransaccion = <T>(fn: (client: PoolClient) => Promise<T>) => Promise<T>

export type ResultadoCompetitionService = { ok: true } | { ok: false; error: string }
export type ResultadoBusquedaCatalogo = { ok: true; competicion: CompeticionCatalogoDTO } | { ok: false; error: string }

const ERROR_NO_ADMIN = 'Solo un administrador puede hacer esto.'

/**
 * Issue #477: si el proveedor distingue id de club (FMVBAdapter), prevalece
 * sobre la comparación por nombre — más fiable ante cualquier variación de
 * formato (tildes, mayúsculas, sufijos). ManualAdapter/CSVAdapter, sin id
 * de club, siguen resolviéndose por nombre como hasta ahora.
 */
function esFilaPropia(fila: ClasificacionDTO, nombreEquipoPropio: string | undefined): boolean {
  return fila.esEquipoPropio || (!!nombreEquipoPropio && fila.equipoNombre.trim().toLowerCase() === nombreEquipoPropio)
}

function posicionValida(posicion: number | null | undefined): number | null {
  return posicion != null && posicion > 0 ? posicion : null
}

/**
 * Feature #799: posición con la que nuestro equipo y el rival llegan a cada
 * partido. Se actualiza solo en los partidos que aún no han empezado, así
 * que, una vez empieza, queda la de la última sincronización anterior (la
 * clasificación se reescribe entera y no guarda histórico). Sin jornadas
 * disputadas, sin posición.
 */
async function guardarPosicionesAlComenzar(
  client: PoolClient,
  competicionId: string,
  clasificacion: ClasificacionDTO[],
  equipoId: string
): Promise<void> {
  const { rows: partidos } = await client.query<{ id: string; rival: string; rival_club_id_externo: string | null }>(
    `select p.id, p.rival, p.rival_club_id_externo
       from partidos p
       join eventos e on e.id = p.evento_id
      where p.competicion_id = $1 and e.fecha_hora > now()`,
    [competicionId]
  )
  if (partidos.length === 0) return

  const conJornadas = hayJornadasDisputadas(clasificacion)
  let posicionPropia: number | null = null
  if (conJornadas) {
    const { rows: equipoRows } = await client.query<{ nombre: string }>('select nombre from equipos where id = $1', [equipoId])
    const nombreEquipoPropio = equipoRows[0]?.nombre.trim().toLowerCase()
    posicionPropia = posicionValida(clasificacion.find((f) => esFilaPropia(f, nombreEquipoPropio))?.posicion)
  }
  for (const partido of partidos) {
    const posicionRival = conJornadas
      ? posicionValida(buscarFilaEquipo(clasificacion, partido.rival, partido.rival_club_id_externo)?.posicion)
      : null
    await client.query('update partidos set posicion_propia = $1, posicion_rival = $2 where id = $3', [
      posicionPropia,
      posicionRival,
      partido.id,
    ])
  }
}

type FilaCompeticion = {
  id: string
  equipo_id: string
  proveedor_id: string
  external_id: string
  temporada_externa: string | null
  /** Feature #764. */
  sets_por_partido: SetsPorPartido
  fecha_fin: string | null
}

const SELECT_COMPETICION =
  'select id, equipo_id, proveedor_id, external_id, temporada_externa, sets_por_partido, fecha_fin from competiciones where id = $1'

/**
 * Única capa de integración con proveedores de competición (issue #358,
 * Fase A del análisis #356): recibe el `CompetitionProvider` ya construido
 * (`ManualAdapter`/`CSVAdapter` hoy; `FMVBAdapter`/`RFEVBAdapter` más
 * adelante, sin cambiar esta clase) — quién construye qué adaptador para
 * qué proveedor es responsabilidad del llamante, no de este servicio.
 *
 * Autenticación resuelta internamente (`obtenerUsuarioActual()` + comprobar
 * `es_admin()`), igual que `crearPartido`/`crearTemporada`
 * (app/admin/temporadas/actions.ts): las tablas de competiciones no tienen
 * política RLS de admin propia todavía (siguen en deny-all total,
 * migrations/1790013705627_357-modelo-datos-competiciones.sql — llegará con
 * #359), así que esta comprobación explícita es la única barrera real.
 */
export class CompetitionService {
  constructor(private readonly provider: CompetitionProvider) {}

  /** Vuelca `provider.listCompetitions()` en `catalogo_competiciones_proveedor` (upsert por `proveedor_id`/`temporada_externa`/`external_id`, ya `UNIQUE` en el esquema). */
  async actualizarCatalogo(proveedorId: string, temporadaExterna: string): Promise<ResultadoCompetitionService> {
    const usuarioId = await obtenerUsuarioActual()
    if (!usuarioId) return { ok: false, error: 'No autenticado' }

    try {
      const competiciones = await this.provider.listCompetitions(temporadaExterna)

      const esAdmin = await conTransaccion(async (client) => {
        if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return false

        for (const c of competiciones) {
          await this.upsertCatalogo(client, proveedorId, c)
        }
        return true
      }, usuarioId)

      if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
      return { ok: true }
    } catch (error) {
      return { ok: false, error: 'No se ha podido actualizar el catálogo: ' + (error as Error).message }
    }
  }

  /**
   * Busca una competición del proveedor por su `externalId` y, si existe, la
   * añade a `catalogo_competiciones_proveedor` (issue #524) — vía de escape
   * de `actualizarCatalogo()` cuando el descubrimiento automático del
   * proveedor no la trae (FMVB/RFEVB dependen de una relación equipo↔club↔
   * grupo de su propio sistema que puede faltar aunque la competición exista
   * y el club participe en ella de verdad). Resuelve el grupo que el admin
   * acaba de localizar navegando `ExploradorCatalogoCompleto` (Tipo →
   * Competición → División → Fase → Grupo, sobre `provider.listarTiposCatalogo()`.../
   * `listarGruposDeFase()`) — nunca un id escrito a mano. Mismo upsert que
   * `actualizarCatalogo()`, para esta única fila — queda cacheada igual que
   * el resto y el desplegable normal ya la ofrece en cuanto se refresca la
   * pantalla.
   */
  async buscarCompeticionPorId(proveedorId: string, externalId: string): Promise<ResultadoBusquedaCatalogo> {
    const usuarioId = await obtenerUsuarioActual()
    if (!usuarioId) return { ok: false, error: 'No autenticado' }

    if (!this.provider.buscarPorId) {
      return { ok: false, error: 'Este proveedor no admite buscar una competición por id.' }
    }

    try {
      const competicion = await this.provider.buscarPorId(externalId)
      if (!competicion) return { ok: false, error: 'No se ha encontrado ninguna competición con ese id.' }

      const esAdmin = await conTransaccion(async (client) => {
        if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return false
        await this.upsertCatalogo(client, proveedorId, competicion)
        return true
      }, usuarioId)

      if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
      return { ok: true, competicion }
    } catch (error) {
      return { ok: false, error: 'No se ha podido buscar la competición: ' + (error as Error).message }
    }
  }

  private async upsertCatalogo(client: PoolClient, proveedorId: string, c: CompeticionCatalogoDTO): Promise<void> {
    await client.query(
      `insert into catalogo_competiciones_proveedor
         (proveedor_id, external_id, temporada_externa, categoria, genero, division, grupo, tipo_competicion, actualizado_en)
       values ($1, $2, $3, $4, $5, $6, $7, $8, now())
       on conflict (proveedor_id, temporada_externa, external_id)
       do update set
         categoria = excluded.categoria,
         genero = excluded.genero,
         division = excluded.division,
         grupo = excluded.grupo,
         tipo_competicion = excluded.tipo_competicion,
         actualizado_en = now()`,
      [proveedorId, c.externalId, c.temporadaExterna, c.categoria, c.genero, c.division, c.grupo, c.tipoCompeticion ?? null]
    )
  }

  /**
   * Sincroniza una competición ya enlazada a un equipo: upsert de
   * `partidos`/`eventos` (deduplicado por `external_id`, índice único
   * `partidos_competicion_external_id_unico`), snapshot de `clasificaciones`
   * (reemplazo completo) y registro en `historial_sincronizaciones_competicion`
   * — tanto en éxito como en error, por eso el registro de fallo va en su
   * propia transacción nueva: si el fallo ocurre a medio camino (p. ej. un
   * INSERT de `partidos` inválido tras haber ya escrito varios), la
   * transacción principal hace ROLLBACK completo (todo o nada) y esa
   * segunda transacción es la única forma de dejar constancia del error sin
   * perderla también.
   */
  async sincronizarCompeticion(competicionId: string): Promise<ResultadoCompetitionService> {
    const usuarioId = await obtenerUsuarioActual()
    if (!usuarioId) return { ok: false, error: 'No autenticado' }

    const previo = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return { esAdmin: false as const, competicion: null }

      const { rows } = await client.query<FilaCompeticion>(SELECT_COMPETICION, [competicionId])
      return { esAdmin: true as const, competicion: rows[0] ?? null }
    }, usuarioId)

    if (!previo.esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    if (!previo.competicion) return { ok: false, error: 'La competición no existe.' }
    return this.ejecutarSincronizacion(previo.competicion, (fn) => conTransaccion(fn, usuarioId))
  }

  /**
   * Misma sincronización que `sincronizarCompeticion()`, sin la comprobación
   * de sesión/admin (issue #491, job de actualización masiva sin sesión de
   * admin, mismo criterio que `cerrarSesionesVencidas()` — issue #32): lee la
   * competición por el camino de sistema (`conTransaccionSistema`, feature
   * #583), igual que ese cron. Pensada para
   * invocarse desde `sincronizarCompeticionesActivas()`, nunca desde una
   * pantalla con usuario autenticado.
   */
  async sincronizarSinSesion(competicionId: string): Promise<ResultadoCompetitionService> {
    const competicion = await conTransaccionSistema(async (client) => {
      const { rows } = await client.query<FilaCompeticion>(SELECT_COMPETICION, [competicionId])
      return rows[0]
    })
    if (!competicion) return { ok: false, error: 'La competición no existe.' }
    return this.ejecutarSincronizacion(competicion, conTransaccionSistema)
  }

  private async ejecutarSincronizacion(
    competicion: FilaCompeticion,
    enTransaccion: EjecutorTransaccion
  ): Promise<ResultadoCompetitionService> {
    // Feature #764: pasada su fecha de fin una competición ya no se
    // sincroniza por ninguna vía (cron, temporada, «Sincronizar ahora»,
    // «Actualizar resultado», edición del enlace). No es un fallo de
    // sincronización: no toca `estado_sync` ni el historial.
    if (competicionTerminada(competicion.fecha_fin, fechaHoyEnZonaClub(await obtenerZonaClub()).fechaISO)) {
      return { ok: false, error: errorCompeticionTerminada(competicion.fecha_fin!) }
    }

    const competicionId = competicion.id
    const ref: CompetitionRef = {
      externalId: competicion.external_id,
      temporadaExterna: competicion.temporada_externa ?? '',
    }

    try {
      const [fixtures, resultadosProveedor, clasificacion, partidosCompeticion] = await Promise.all([
        this.provider.getFixtures(ref),
        this.provider.getResults(ref),
        this.provider.getStandings(ref),
        // Feature #868: sin esta operación (Manual, CSV) no se guarda nada.
        this.provider.getCompetitionMatches?.(ref),
      ])
      // Feature #769: un partido "finalizado" sin ganador (acta irregular)
      // se guarda como no finalizado y sin marcador, y genera una alerta.
      // Feature #764: según los sets por partido de la competición.
      const sets = competicion.sets_por_partido
      const externalIdsActaIrregular = resultadosProveedor.filter((r) => esActaIrregular(r, sets)).map((r) => r.externalId)
      const resultados = resultadosProveedor.map((r) => corregirActaIrregular(r, sets))

      // Feature #860: actas de los partidos finalizados, pedidas antes de abrir la transacción de escritura.
      const actas = await enTransaccion((client) =>
        obtenerActasPendientes(client, this.provider, competicion.proveedor_id, competicionId, resultados)
      )

      const conflictos = await enTransaccion(async (client) => {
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

        // Issue #391: cada sincronización recalcula y aplica el estado que
        // devuelve el proveedor para cada partido (no solo 'finalizado') —
        // no hace falta backfill de los partidos ya cargados, su estado se
        // corrige solo en la siguiente sincronización.
        // Feature #799: un resultado puesto a mano no se pisa hasta que el
        // organizador da el partido por finalizado con un marcador válido
        // (el acta irregular ya llega aquí como no finalizado): entonces
        // manda el suyo y la marca desaparece.
        const { rows: filasManuales } = await client.query<{ external_id: string }>(
          'select external_id from partidos where competicion_id = $1 and resultado_manual and external_id is not null',
          [competicionId]
        )
        const externalIdsManuales = new Set(filasManuales.map((f) => f.external_id))
        const externalIdsOficiales = resultados
          .filter((r) => externalIdsManuales.has(r.externalId) && r.estado === 'finalizado' && r.setsFavor != null && r.setsContra != null)
          .map((r) => r.externalId)
        if (externalIdsOficiales.length > 0) {
          await client.query(
            'update partidos set resultado_manual = false where competicion_id = $1 and external_id = any($2::text[])',
            [competicionId, externalIdsOficiales]
          )
        }
        const externalIdsProtegidos = new Set([...externalIdsManuales].filter((id) => !externalIdsOficiales.includes(id)))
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

        await guardarActas(client, competicionId, actas)

        // Feature #877: acta de la liga del club (solo `LigaAdapter` la da). Un
        // partido que ya no está finalizado o sin acta la pierde.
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

        if (externalIdsActaIrregular.length > 0) {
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
            [competicionId, externalIdsActaIrregular]
          )
          await crearAlertasActaIrregular(client, competicionId, externalIdsActaIrregular)
        }

        await client.query('delete from clasificaciones where competicion_id = $1', [competicionId])
        if (clasificacion.length > 0) {
          const { rows: equipoRows } = await client.query<{ nombre: string }>('select nombre from equipos where id = $1', [
            competicion.equipo_id,
          ])
          const nombreEquipoPropio = equipoRows[0]?.nombre.trim().toLowerCase()
          for (const fila of clasificacion) {
            const equipoIdPropio = esFilaPropia(fila, nombreEquipoPropio) ? competicion.equipo_id : null
            await client.query(
              `insert into clasificaciones
                 (competicion_id, equipo_nombre, equipo_id, posicion, puntos, partidos_jugados, partidos_ganados, partidos_perdidos, club_id_externo,
                  partidos_ganados_3, partidos_ganados_2, partidos_perdidos_1, partidos_perdidos_0,
                  sets_favor, sets_contra, puntos_favor, puntos_contra)
               values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
              [
                competicionId,
                fila.equipoNombre,
                equipoIdPropio,
                fila.posicion,
                fila.puntos,
                fila.partidosJugados,
                fila.partidosGanados,
                fila.partidosPerdidos,
                fila.clubIdExterno,
                // Feature #742: solo FMVB/RFEVB dan el desglose.
                fila.partidosGanados3 ?? null,
                fila.partidosGanados2 ?? null,
                fila.partidosPerdidos1 ?? null,
                fila.partidosPerdidos0 ?? null,
                fila.setsFavor ?? null,
                fila.setsContra ?? null,
                fila.puntosFavor ?? null,
                fila.puntosContra ?? null,
              ]
            )
          }
        }

        await guardarPosicionesAlComenzar(client, competicionId, clasificacion, competicion.equipo_id)

        // Feature #868: todos los partidos del grupo, para el resto de la jornada y el historial del rival.
        if (partidosCompeticion) await guardarPartidosCompeticion(client, competicionId, partidosCompeticion, sets)

        await client.query(
          `update competiciones
             set estado_sync = 'sincronizado', ultima_sincronizacion_en = now(), ultimo_error = null, updated_at = now()
           where id = $1`,
          [competicionId]
        )
        await client.query(
          `insert into historial_sincronizaciones_competicion (competicion_id, proveedor_id, resultado, detalle)
           values ($1, $2, 'exito', $3)`,
          [
            competicionId,
            competicion.proveedor_id,
            `${fixtures.length} partido(s), ${clasificacion.length} clasificado(s)` +
              (partidosEliminados > 0 ? `, ${partidosEliminados} obsoleto(s) eliminado(s)` : ''),
          ]
        )

        // Feature #587: los partidos nuevos quedan asignados al principal del
        // equipo y los cambios de fecha/estado recalculan los solapes de
        // entrenador (triggers en BD) — aquí solo se recogen para avisar.
        return conflictosPartidoDeEstaTransaccion(client)
      })

      notificarConflictosPartido(conflictos)
      await this.guardarEscudos(competicion.proveedor_id, fixtures, clasificacion, enTransaccion)
      return { ok: true }
    } catch (error) {
      const mensaje = (error as Error).message
      try {
        await enTransaccion(async (client) => {
          await client.query(
            `update competiciones set estado_sync = 'error', ultimo_error = $1, updated_at = now() where id = $2`,
            [mensaje, competicionId]
          )
          await client.query(
            `insert into historial_sincronizaciones_competicion (competicion_id, proveedor_id, resultado, detalle)
             values ($1, $2, 'error', $3)`,
            [competicionId, competicion.proveedor_id, mensaje]
          )
        })
      } catch {
        // Si ni siquiera se puede dejar constancia del fallo, no hay más que hacer aquí.
      }
      return { ok: false, error: 'No se ha podido sincronizar: ' + mensaje }
    }
  }

  /**
   * Techdebt #738: guarda los escudos de los clubes de la competición que
   * aún no estén en la app (equipos propios, rivales y filas de
   * clasificación), para no pedirlos a la federación en cada uso. Fuera de
   * la transacción de la sincronización, y sin hacerla fallar: un escudo que
   * no se puede guardar ahora se carga al pedirlo (`/api/escudos`).
   */
  private async guardarEscudos(
    proveedorId: string,
    fixtures: FixtureDTO[],
    clasificacion: ClasificacionDTO[],
    enTransaccion: EjecutorTransaccion
  ): Promise<void> {
    try {
      const { rows } = await enTransaccion((client) =>
        client.query<{ code: string }>('select code from proveedores_competicion where id = $1', [proveedorId])
      )
      if (!rows[0]) return
      const clubIds = [
        ...fixtures.flatMap((f) => [f.clubIdExterno, f.rivalClubIdExterno]),
        ...clasificacion.map((fila) => fila.clubIdExterno),
      ]
      await guardarEscudosQueFaltan(enTransaccion, rows[0].code, clubIds)
    } catch (error) {
      console.warn('No se han podido guardar los escudos de la competición:', (error as Error).message)
    }
  }
}
