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

/**
 * Feature #1090: el organizador no publica escudos (ADS, cuyo `code` es
 * `clupik-<slug>`, `proveedores_competicion_code_clupik_check`) y el de
 * nuestro equipo es el del club (`clubes.escudo_url`). Lo usa `EscudoEquipo`
 * con el escudo que da `useEscudoClub()`; los rivales no tienen escudo.
 */
export function proveedorUsaEscudoDelClub(proveedorCode: string | null | undefined): boolean {
  return !!proveedorCode && proveedorCode.startsWith('clupik-')
}
