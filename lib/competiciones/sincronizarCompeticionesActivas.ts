import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { CompetitionService, type ResultadoCompetitionService } from './CompetitionService'
import { construirAdaptador } from './proveedores/construirAdaptador'
import { contextoDeCompeticion } from './contextoOrganizador'
import { sqlCompeticionVigente } from './reglasCompeticion'
import { mensajeDeSincronizacion } from '@/lib/actions/erroresBD'

export type ResultadoSincronizacionMasiva = {
  competicionId: string
  resultado: ResultadoCompetitionService
}

export type FilaCompeticionActiva = { id: string; adaptador: string }

/**
 * Sincroniza todas las competiciones activas sin depender de una sesión de
 * admin (issue #491), mismo criterio que `cerrarSesionesVencidas()` (issue
 * #32): camino de sistema (`conTransaccionSistema`, feature #583), pensada
 * para invocarse desde un cron.
 *
 * "Activa" = proveedor con sincronización real (`activo` y distinto de
 * 'manual', que no tiene nada que sincronizar), temporada del equipo
 * todavía abierta (`temporadas.cerrada = false`) y sin fecha de fin pasada
 * (feature #764).
 *
 * Un fallo al sincronizar una competición (incluido que su adaptador no
 * esté implementado todavía, ver `construirAdaptador`) no debe impedir
 * sincronizar el resto — cada una ya audita su propio resultado en
 * `historial_sincronizaciones_competicion`, igual que hace hoy una
 * sincronización manual. Feature #751: cada competición se sincroniza con
 * los datos del club de su temporada (`contextoDeCompeticion`); si faltan,
 * el error del adaptador queda en `ultimo_error` como cualquier otro.
 */
export async function sincronizarCompeticionesActivas(): Promise<ResultadoSincronizacionMasiva[]> {
  const { rows } = await conTransaccionSistema((client) =>
    client.query<FilaCompeticionActiva>(
      `select c.id, pc.adaptador
       from competiciones c
       join proveedores_competicion pc on pc.id = c.proveedor_id
       join equipos e on e.id = c.equipo_id
       join temporadas t on t.id = e.temporada_id
      where pc.activo = true
        and pc.adaptador <> 'manual'
        and t.cerrada = false
        and ${sqlCompeticionVigente('c')}`
    )
  )

  return sincronizarFilas(rows)
}

/**
 * Misma sincronización que `sincronizarCompeticionesActivas()`, pero
 * limitada a las competiciones de una temporada concreta (issue #494,
 * botón "Actualizar todo" del listado de competiciones de la temporada) en vez de a todas
 * las temporadas abiertas (y también sin las terminadas, feature #764) — el llamante (`sincronizarTemporadaAction`) ya
 * comprueba `es_admin()`/temporada abierta antes de invocarla.
 */
export async function sincronizarCompeticionesDeTemporada(temporadaId: string): Promise<ResultadoSincronizacionMasiva[]> {
  const { rows } = await conTransaccionSistema((client) =>
    client.query<FilaCompeticionActiva>(
      `select c.id, pc.adaptador
       from competiciones c
       join proveedores_competicion pc on pc.id = c.proveedor_id
       join equipos e on e.id = c.equipo_id
      where e.temporada_id = $1
        and pc.activo = true
        and pc.adaptador <> 'manual'
        and ${sqlCompeticionVigente('c')}`,
      [temporadaId]
    )
  )

  return sincronizarFilas(rows)
}

/**
 * Sincroniza una a una las competiciones dadas por el camino de sistema. La
 * comparten los dos crons anteriores y la actualización automática tras
 * cada partido (feature #601, `actualizarPartidosJugados`).
 */
export async function sincronizarFilas(rows: FilaCompeticionActiva[]): Promise<ResultadoSincronizacionMasiva[]> {
  const resultados: ResultadoSincronizacionMasiva[] = []

  for (const fila of rows) {
    try {
      const contexto = await conTransaccionSistema((client) => contextoDeCompeticion(client, fila.id))
      const servicio = new CompetitionService(construirAdaptador(fila.adaptador, contexto ?? undefined))
      const resultado = await servicio.sincronizarSinSesion(fila.id)
      resultados.push({ competicionId: fila.id, resultado })
    } catch (error) {
      resultados.push({
        competicionId: fila.id,
        resultado: { ok: false, error: 'No se ha podido sincronizar: ' + mensajeDeSincronizacion(error) },
      })
    }
  }

  return resultados
}
