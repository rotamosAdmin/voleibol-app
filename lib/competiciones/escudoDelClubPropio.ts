import { urlEscudo } from './urlEscudo'

// Escudo del club propio en un proveedor con escudo (issue #505): la URL del
// proxy de escudos con el id del club en ese proveedor. Desde la feature
// #751 ese id es `configuracion->>'clubId'` del organizador en la temporada
// del equipo (`temporada_organizadores`), el mismo dato con el que su
// adaptador distingue local/visitante — antes, una variable de entorno.
// `undefined` (no `null`) para un proveedor sin escudo (manual/csv) o sin
// el dato configurado, para poder usar `??` con el respaldo de
// `clubes.escudo_url`. Extraída de `obtenerMiEquipoDeportista` en la issue
// #529 (la reutiliza `obtenerMisEquiposEntrenador`).
export function escudoDelClubPropio(
  proveedorCode: string | null | undefined,
  clubIdExterno: string | null | undefined
): string | undefined {
  if (proveedorCode !== 'fmvb' && proveedorCode !== 'rfevb') return undefined
  return clubIdExterno ? urlEscudo(proveedorCode, clubIdExterno) : undefined
}
