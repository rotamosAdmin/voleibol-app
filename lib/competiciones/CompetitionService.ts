import type { PoolClient } from 'pg'
import { conTransaccion, conTransaccionSistema } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { conflictosPartidoDeEstaTransaccion, notificarConflictosPartido } from '@/lib/partidos/conflictosPartido'
import type {
  ClasificacionDTO,
  CompeticionCatalogoDTO,
  CompetitionProvider,
  CompetitionRef,
  FixtureDTO,
} from './proveedores/CompetitionProvider'
import { guardarEscudosQueFaltan } from './escudosGuardados'
import { corregirActaIrregular, esActaIrregular } from './actaIrregular'
import { guardarActas, obtenerActasPendientes } from './actasPartidos'
import { guardarPartidosCompeticion } from './partidosCompeticion'
import { competicionTerminada, errorCompeticionTerminada, type SetsPorPartido } from './reglasCompeticion'
import { obtenerZonaClub } from '@/lib/club'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import {
  aplicarResultados,
  borrarPartidosObsoletos,
  guardarActasLiga,
  guardarFixtures,
  liberarResultadoManual,
  limpiarActasIrregulares,
} from './escrituraPartidosSincronizados'
import { guardarClasificacion, guardarPosicionesAlComenzar, marcarSincronizada } from './escrituraClasificacionSincronizada'
import { ERROR_SESION_CADUCADA, mensajeDeSincronizacion, datosSeguros } from '@/lib/actions/erroresBD'

// Feature #583: la sincronización corre en nombre del admin que la lanza o,
// desde el cron, por el camino de sistema.
type EjecutorTransaccion = <T>(fn: (client: PoolClient) => Promise<T>) => Promise<T>

export type ResultadoCompetitionService = { ok: true } | { ok: false; error: string }
/** Feature #1022: partido con resultado manual cuyo resultado oficial pide el organizador en esta sincronización. */
export type OpcionesSincronizacion = { liberarPartidoId?: string }

export type ResultadoBusquedaCatalogo = { ok: true; competicion: CompeticionCatalogoDTO } | { ok: false; error: string }

const ERROR_NO_ADMIN = 'Solo un administrador puede hacer esto.'

type FilaCompeticion = {
  id: string
  equipo_id: string
  proveedor_id: string
  external_id: string
  temporada_externa: string | null
  /** Feature #764. */
  sets_por_partido: SetsPorPartido
  fecha_fin: string | null
  /** Feature #1062: equipo propio en el organizador (Clupik). */
  equipo_externo: string | null
}

const SELECT_COMPETICION =
  'select id, equipo_id, proveedor_id, external_id, temporada_externa, sets_por_partido, fecha_fin, equipo_externo from competiciones where id = $1'

/**
 * Única capa de integración con proveedores de competición (issue #358,
 * Fase A del análisis #356): recibe el `CompetitionProvider` ya construido
 * (`ManualAdapter`/`CSVAdapter` hoy; `FMVBAdapter`/`RFEVBAdapter` más
 * adelante, sin cambiar esta clase) — quién construye qué adaptador para
 * qué proveedor es responsabilidad del llamante, no de este servicio.
 *
 * Autenticación resuelta internamente (`obtenerUsuarioActual()` +
 * `gestionarDeportivo`), igual que `crearPartido`/`crearTemporada`
 * (app/admin/temporadas/actions.ts); el RLS de las tablas de competiciones
 * pide lo mismo (techdebt #985) y es la segunda barrera.
 */
export class CompetitionService {
  constructor(private readonly provider: CompetitionProvider) {}

  /** Vuelca `provider.listCompetitions()` en `catalogo_competiciones_proveedor` (upsert por `proveedor_id`/`temporada_externa`/`external_id`, ya `UNIQUE` en el esquema). */
  async actualizarCatalogo(proveedorId: string, temporadaExterna: string): Promise<ResultadoCompetitionService> {
    const usuarioId = await obtenerUsuarioActual()
    if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }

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
      return { ok: false, error: 'No se ha podido actualizar el catálogo: ' + mensajeDeSincronizacion(error) }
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
    if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }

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
      return { ok: false, error: 'No se ha podido buscar la competición: ' + mensajeDeSincronizacion(error) }
    }
  }

  private async upsertCatalogo(client: PoolClient, proveedorId: string, c: CompeticionCatalogoDTO): Promise<void> {
    await client.query(
      `insert into catalogo_competiciones_proveedor
         (proveedor_id, external_id, temporada_externa, categoria, genero, division, grupo, tipo_competicion)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (proveedor_id, temporada_externa, external_id)
       do update set
         categoria = excluded.categoria,
         genero = excluded.genero,
         division = excluded.division,
         grupo = excluded.grupo,
         tipo_competicion = excluded.tipo_competicion`,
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
  async sincronizarCompeticion(competicionId: string, opciones: OpcionesSincronizacion = {}): Promise<ResultadoCompetitionService> {
    const usuarioId = await obtenerUsuarioActual()
    if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }

    const previo = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return { esAdmin: false as const, competicion: null }

      const { rows } = await client.query<FilaCompeticion>(SELECT_COMPETICION, [competicionId])
      return { esAdmin: true as const, competicion: rows[0] ?? null }
    }, usuarioId)

    if (!previo.esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    if (!previo.competicion) return { ok: false, error: 'La competición no existe.' }
    return this.ejecutarSincronizacion(previo.competicion, (fn) => conTransaccion(fn, usuarioId), opciones)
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
    enTransaccion: EjecutorTransaccion,
    opciones: OpcionesSincronizacion = {}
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
      equipoExterno: competicion.equipo_externo,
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
        await guardarFixtures(client, competicion, fixtures)
        const partidosEliminados = await borrarPartidosObsoletos(client, competicionId, fixtures, resultados)
        // Feature #1022: un resultado manual solo se libera aquí, a petición del organizador.
        if (opciones.liberarPartidoId) await liberarResultadoManual(client, competicionId, opciones.liberarPartidoId)
        const resultadosAplicables = await aplicarResultados(client, competicionId, resultados)
        await guardarActas(client, competicionId, actas)
        await guardarActasLiga(client, competicionId, resultadosAplicables)
        await limpiarActasIrregulares(client, competicionId, externalIdsActaIrregular)
        await guardarClasificacion(client, competicion, clasificacion)
        await guardarPosicionesAlComenzar(client, competicionId, clasificacion, competicion.equipo_id)

        // Feature #868: todos los partidos del grupo, para el resto de la jornada y el historial del rival.
        if (partidosCompeticion) await guardarPartidosCompeticion(client, competicionId, partidosCompeticion, sets)

        await marcarSincronizada(client, competicion, { partidos: fixtures.length, clasificados: clasificacion.length, eliminados: partidosEliminados })

        // Feature #587: los partidos nuevos quedan asignados al principal del
        // equipo y los cambios de fecha/estado recalculan los solapes de
        // entrenador (triggers en BD) — aquí solo se recogen para avisar.
        return conflictosPartidoDeEstaTransaccion(client)
      })

      notificarConflictosPartido(conflictos)
      await this.guardarEscudos(competicion.proveedor_id, fixtures, clasificacion, enTransaccion)
      return { ok: true }
    } catch (error) {
      const mensaje = mensajeDeSincronizacion(error)
      try {
        await enTransaccion(async (client) => {
          await client.query(
            `update competiciones set estado_sync = 'error', ultimo_error = $1 where id = $2`,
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
      console.warn('No se han podido guardar los escudos de la competición:', datosSeguros(error))
    }
  }
}
