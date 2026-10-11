import { ManualAdapter } from './ManualAdapter'
import { FMVBAdapter, obtenerEscudoFMVB, obtenerPabellonesClubFMVB } from './FMVBAdapter'
import { RFEVBAdapter, obtenerEscudoRFEVB, obtenerPabellonesClubRFEVB } from './RFEVBAdapter'
import type { CampoConfiguracionOrganizador, CompetitionProvider, PabellonExternoDTO } from './CompetitionProvider'

/**
 * Resuelve el `CompetitionProvider` a partir de `proveedores_competicion.adaptador`
 * (issue #359) — quién construye qué adaptador es responsabilidad del
 * llamante, nunca de `CompetitionService` (docs/ARCHITECTURE.md). `csv` no
 * tiene fila de proveedor sembrada todavía (`CSVAdapter` recibe el contenido
 * ya subido por el admin, sin encajar en este flujo por `proveedor_id`) —
 * lanza en vez de construir un `ManualAdapter` en silencio, que sincronizaría
 * sin avisar que no hace nada.
 */
export function construirAdaptador(adaptador: string): CompetitionProvider {
  switch (adaptador) {
    case 'manual':
      return new ManualAdapter()
    case 'fmvb':
      return new FMVBAdapter()
    case 'rfevb':
      return new RFEVBAdapter()
    default:
      throw new Error(`Adaptador "${adaptador}" todavía no está disponible desde esta pantalla.`)
  }
}

/**
 * Campos de configuración del club que declara el adaptador (feature #750,
 * bloque «Organizadores» de Temporadas). `csv` (sin fila sembrada ni
 * constructor sin contenido) y cualquier adaptador que `construirAdaptador`
 * no sepa construir no piden ninguno.
 */
export function camposConfiguracionDelAdaptador(adaptador: string): CampoConfiguracionOrganizador[] {
  if (adaptador !== 'manual' && adaptador !== 'fmvb' && adaptador !== 'rfevb') return []
  return [...(construirAdaptador(adaptador).camposConfiguracion ?? [])]
}

/**
 * Resuelve la función de escudo del proveedor a partir de
 * `proveedores_competicion.code` (issue #505, generaliza `/api/escudos/[clubIdExterno]`
 * de la #460 a más de un proveedor) — mismo criterio que `construirAdaptador`:
 * quién sabe qué proveedor da escudo es responsabilidad de esta función,
 * nunca de la ruta que la llama. `manual`/`csv` no tienen proveedor de
 * escudos (sin id de club externo que consultar): devuelven `null` en vez de
 * lanzar, para que la ruta responda 404 igual que un escudo no encontrado.
 */
export function obtenerEscudoDelProveedor(
  proveedorCode: string,
  clubIdExterno: string
): Promise<{ cuerpo: ArrayBuffer; contentType: string } | null> {
  switch (proveedorCode) {
    case 'fmvb':
      return obtenerEscudoFMVB(clubIdExterno)
    case 'rfevb':
      return obtenerEscudoRFEVB(clubIdExterno)
    default:
      return Promise.resolve(null)
  }
}

/** Si `obtenerEscudoDelProveedor` sabe pedir escudos a ese proveedor (techdebt #738: nada que guardar de `manual`/`csv` ni de un código inventado). */
export function proveedorConEscudos(proveedorCode: string): boolean {
  return proveedorCode === 'fmvb' || proveedorCode === 'rfevb'
}

/**
 * Resuelve los pabellones del club en el proveedor a partir de
 * `proveedores_competicion.code` (issue #509) — mismo criterio que
 * `obtenerEscudoDelProveedor`. `manual`/`csv` no tienen catálogo de
 * pabellones (sin API de terceros que consultar): devuelven `[]` en vez de
 * lanzar, para que el selector del admin simplemente no ofrezca nada en vez
 * de romper.
 */
export function obtenerPabellonesDelProveedor(proveedorCode: string): Promise<PabellonExternoDTO[]> {
  switch (proveedorCode) {
    case 'fmvb':
      return obtenerPabellonesClubFMVB()
    case 'rfevb':
      return obtenerPabellonesClubRFEVB()
    default:
      return Promise.resolve([])
  }
}
