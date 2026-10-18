import type { PoolClient } from 'pg'
import type { CompetitionProvider, ResultadoDTO } from './proveedores/CompetitionProvider'

const PETICIONES_SIMULTANEAS = 5

/**
 * Feature #860: enlaces de acta que faltan por guardar. Solo si el
 * organizador ofrece acta (`proveedores_competicion.ofrece_acta`) y su
 * adaptador sabe darla, y solo de los partidos finalizados (sin acta
 * irregular: `resultados` llega ya corregido) que aún no la tienen. Las
 * peticiones se hacen fuera de la transacción de la sincronización; un fallo
 * al pedir un acta no falla la sincronización (se reintenta en la siguiente).
 */
export async function obtenerActasPendientes(
  client: PoolClient,
  provider: CompetitionProvider,
  proveedorId: string,
  competicionId: string,
  resultados: ResultadoDTO[]
): Promise<Map<string, string>> {
  const actas = new Map<string, string>()
  if (!provider.obtenerActa) return actas

  const finalizados = resultados
    .filter((r) => r.estado === 'finalizado' && r.setsFavor != null && r.setsContra != null)
    .map((r) => r.externalId)
  if (finalizados.length === 0) return actas

  const { rows: proveedor } = await client.query<{ ofrece_acta: boolean }>(
    'select ofrece_acta from proveedores_competicion where id = $1',
    [proveedorId]
  )
  if (!proveedor[0]?.ofrece_acta) return actas

  // Un partido nuevo aún no está en la base de datos: también le falta el acta.
  const { rows: conActa } = await client.query<{ external_id: string }>(
    'select external_id from partidos where competicion_id = $1 and acta_url is not null and external_id = any($2::text[])',
    [competicionId, finalizados]
  )
  const yaGuardadas = new Set(conActa.map((p) => p.external_id))
  const pendientes = finalizados.filter((id) => !yaGuardadas.has(id))

  for (let i = 0; i < pendientes.length; i += PETICIONES_SIMULTANEAS) {
    await Promise.all(
      pendientes.slice(i, i + PETICIONES_SIMULTANEAS).map(async (externalId) => {
        try {
          const url = await provider.obtenerActa!(externalId)
          if (url) actas.set(externalId, url)
        } catch {
          // Se reintenta en la siguiente sincronización.
        }
      })
    )
  }
  return actas
}

/** Guarda los enlaces de `obtenerActasPendientes` (no en un resultado puesto a mano: no es el del organizador). */
export async function guardarActas(client: PoolClient, competicionId: string, actas: Map<string, string>): Promise<void> {
  for (const [externalId, url] of actas) {
    await client.query(
      `update partidos set acta_url = $1
        where competicion_id = $2 and external_id = $3 and estado = 'finalizado' and not resultado_manual`,
      [url, competicionId, externalId]
    )
  }
}
