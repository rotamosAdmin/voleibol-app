import { ManualAdapter } from './ManualAdapter'
import { FMVBAdapter, obtenerEscudoFMVB, obtenerPabellonesClubFMVB } from './FMVBAdapter'
import { RFEVBAdapter, obtenerEscudoRFEVB, obtenerPabellonesClubRFEVB } from './RFEVBAdapter'
import { LigaAdapter } from './LigaAdapter'
import { ClupikAdapter } from './ClupikAdapter'
import { obtenerEscudoClupik } from './ClienteClupik'
import { obtenerEscudoParticipanteLiga } from '@/lib/ligas/escudoParticipanteLiga'
import type { CampoConfiguracionOrganizador, CompetitionProvider, ContextoOrganizador, PabellonExternoDTO } from './CompetitionProvider'

/**
 * Resuelve el `CompetitionProvider` a partir de `proveedores_competicion.adaptador`
 * (issue #359) — quién construye qué adaptador es responsabilidad del
 * llamante, nunca de `CompetitionService` (docs/ARCHITECTURE.md). `csv` no
 * tiene fila de proveedor sembrada todavía (`CSVAdapter` recibe el contenido
 * ya subido por el admin, sin encajar en este flujo por `proveedor_id`) —
 * lanza en vez de construir un `ManualAdapter` en silencio, que sincronizaría
 * sin avisar que no hace nada.
 *
 * Feature #751: `contexto` son los datos del club del organizador en la
 * temporada (lib/competiciones/contextoOrganizador.ts), que FMVB y RFEVB
 * leían antes de variables de entorno. Sin él solo funciona lo que no
 * depende del club (la exploración del catálogo completo, los campos de
 * configuración).
 */
export function construirAdaptador(adaptador: string, contexto?: ContextoOrganizador): CompetitionProvider {
  switch (adaptador) {
    case 'manual':
      return new ManualAdapter()
    case 'fmvb':
      return new FMVBAdapter(contexto)
    case 'rfevb':
      return new RFEVBAdapter(contexto)
    case 'liga':
      return new LigaAdapter(contexto)
    case 'clupik':
      return new ClupikAdapter()
    default:
      throw new Error(`Adaptador "${adaptador}" todavía no está disponible desde esta pantalla.`)
  }
}

const ADAPTADORES_CONSTRUIBLES = new Set(['manual', 'fmvb', 'rfevb', 'liga', 'clupik'])

/**
 * Campos de configuración del club que declara el adaptador (feature #750,
 * bloque «Organizadores» de Temporadas). `csv` (sin fila sembrada ni
 * constructor sin contenido) y cualquier adaptador que `construirAdaptador`
 * no sepa construir no piden ninguno.
 */
export function camposConfiguracionDelAdaptador(adaptador: string): CampoConfiguracionOrganizador[] {
  if (!ADAPTADORES_CONSTRUIBLES.has(adaptador)) return []
  return [...(construirAdaptador(adaptador).camposConfiguracion ?? [])]
}

/** Logo que declara el adaptador (feature #762), o `null` — mismo criterio que `camposConfiguracionDelAdaptador`. */
export function escudoOrganizadorDelAdaptador(adaptador: string): string | null {
  if (!ADAPTADORES_CONSTRUIBLES.has(adaptador)) return null
  return construirAdaptador(adaptador).escudoOrganizador ?? null
}

/** Si el adaptador sabe obtener el acta de un partido (feature #860): solo entonces tiene sentido «Ofrece acta». */
export function adaptadorObtieneActas(adaptador: string): boolean {
  if (!ADAPTADORES_CONSTRUIBLES.has(adaptador)) return false
  return typeof construirAdaptador(adaptador).obtenerActa === 'function'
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
      // Feature #851: el «club» de una liga es un participante; su escudo es el de su club.
      if (esProveedorLiga(proveedorCode)) return obtenerEscudoParticipanteLiga(clubIdExterno)
      // Feature #1062: en Clupik, la clave de la imagen del escudo del club.
      if (esProveedorClupik(proveedorCode)) return obtenerEscudoClupik(clubIdExterno)
      return Promise.resolve(null)
  }
}

/** Si `obtenerEscudoDelProveedor` sabe pedir escudos a ese proveedor (techdebt #738: nada que guardar de `manual`/`csv` ni de un código inventado). */
export function proveedorConEscudos(proveedorCode: string): boolean {
  return proveedorCode === 'fmvb' || proveedorCode === 'rfevb' || esProveedorLiga(proveedorCode) || esProveedorClupik(proveedorCode)
}

/** Una liga del club (`crearLiga` le da el código `liga-<8 hex>`): su escudo viene de la propia app (feature #851). */
export function esProveedorLiga(proveedorCode: string): boolean {
  return /^liga-[0-9a-f]{8}$/.test(proveedorCode)
}

/**
 * Un organizador que publica en Clupik (feature #1062): su código empieza por
 * `clupik-` (`clupik-ads-sierra`), lo exige el CHECK
 * `proveedores_competicion_code_clupik_check`. Así sus escudos se reconocen
 * por el código, como los de una liga, para cualquier organizador de Clupik.
 */
export function esProveedorClupik(proveedorCode: string): boolean {
  return /^clupik-[a-z0-9-]{1,40}$/.test(proveedorCode)
}

/**
 * Resuelve los pabellones del club en el proveedor a partir de
 * `proveedores_competicion.code` (issue #509) — mismo criterio que
 * `obtenerEscudoDelProveedor`. `manual`/`csv` no tienen catálogo de
 * pabellones (sin API de terceros que consultar): devuelven `[]` en vez de
 * lanzar, para que el selector del admin simplemente no ofrezca nada en vez
 * de romper. Feature #751: el id del club sale de `contexto` (temporada activa).
 */
export function obtenerPabellonesDelProveedor(proveedorCode: string, contexto: ContextoOrganizador): Promise<PabellonExternoDTO[]> {
  switch (proveedorCode) {
    case 'fmvb':
      return obtenerPabellonesClubFMVB(contexto)
    case 'rfevb':
      return obtenerPabellonesClubRFEVB(contexto)
    default:
      return Promise.resolve([])
  }
}
