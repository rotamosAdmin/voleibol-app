import { ManualAdapter } from './ManualAdapter'
import { FMVBAdapter } from './FMVBAdapter'
import type { CompetitionProvider } from './CompetitionProvider'

/**
 * Resuelve el `CompetitionProvider` a partir de `proveedores_competicion.adaptador`
 * (issue #359) — quién construye qué adaptador es responsabilidad del
 * llamante, nunca de `CompetitionService` (docs/ARCHITECTURE.md). `csv` no
 * tiene fila de proveedor sembrada todavía (`CSVAdapter` recibe el contenido
 * ya subido por el admin, sin encajar en este flujo por `proveedor_id`) y
 * `rfevb` no tiene adaptador implementado — ambos lanzan en vez de construir
 * un `ManualAdapter` en silencio, que sincronizaría sin avisar que no hace nada.
 */
export function construirAdaptador(adaptador: string): CompetitionProvider {
  switch (adaptador) {
    case 'manual':
      return new ManualAdapter()
    case 'fmvb':
      return new FMVBAdapter()
    default:
      throw new Error(`Adaptador "${adaptador}" todavía no está disponible desde esta pantalla.`)
  }
}
