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
 * Qué competiciones entran en la sincronización diaria (feature #1062): las
 * de Clupik van aparte, a las 16:00 (docs/DECISIONES.md §«Organizadores de
 * competición»); `general` es el resto, a las 03:15.
 */
export const GRUPOS_SINCRONIZACION = ['general', 'clupik'] as const
export type GrupoSincronizacion = (typeof GRUPOS_SINCRONIZACION)[number]

export function esGrupoSincronizacion(valor: unknown): valor is GrupoSincronizacion {
  return (GRUPOS_SINCRONIZACION as readonly unknown[]).includes(valor)
}

/** Condición SQL sobre `pc` (proveedores_competicion) para las competiciones de un grupo. */
export function sqlGrupoSincronizacion(grupo: GrupoSincronizacion, alias = 'pc'): string {
  return grupo === 'clupik' ? `${alias}.adaptador = 'clupik'` : `${alias}.adaptador <> 'clupik'`
}

/**
 * Sincroniza todas las competiciones activas sin depender de una sesión de
 * admin (issue #491), mismo criterio que `cerrarSesionesVencidas()` (issue
 * #32): camino de sistema (`conTransaccionSistema`, feature #583), pensada
 * para invocarse desde un cron.
 *
 * "Activa" = proveedor con sincronización real (`activo` y distinto de
 * 'manual', que no tiene nada que sincronizar), temporada del equipo
 * todavía abierta (`temporadas.cerrada = false`) y sin fecha de fin pasada
 * (feature #764). Feature #1062: solo las del `grupo` indicado (las de
 * Clupik tienen su propia hora).
 *
 * Un fallo al sincronizar una competición (incluido que su adaptador no
 * esté implementado todavía, ver `construirAdaptador`) no debe impedir
 * sincronizar el resto — cada una ya audita su propio resultado en
 * `historial_sincronizaciones_competicion`, igual que hace hoy una
 * sincronización manual. Feature #751: cada competición se sincroniza con
 * los datos del club de su temporada (`contextoDeCompeticion`); si faltan,
 * el error del adaptador queda en `ultimo_error` como cualquier otro.
 */
export async function sincronizarCompeticionesActivas(grupo: GrupoSincronizacion = 'general'): Promise<ResultadoSincronizacionMasiva[]> {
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
        and ${sqlGrupoSincronizacion(grupo)}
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
 * comprueba `es_admin()`/temporada abierta antes de invocarla. Incluye las de
 * Clupik (feature #1062).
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
