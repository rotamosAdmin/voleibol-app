import { urlEscudo } from './urlEscudo'

// Id del club propio en el sistema de cada proveedor con escudo (issue
// #505) — misma variable de entorno que ya usa su adaptador
// (`FMVBAdapter`/`RFEVBAdapter`) para filtrar local/visitante, reutilizada
// aquí para construir la URL del proxy de escudos. `undefined` (no `null`)
// para un proveedor sin escudo (manual/csv) o sin la variable configurada,
// para poder usar `??` con el respaldo de `clubes.escudo_url`. Extraída de
// `obtenerMiEquipoDeportista` en la issue #529 (la reutiliza
// `obtenerMisEquiposEntrenador`).
export function escudoDelClubPropio(proveedorCode: string | null | undefined): string | undefined {
  const idClub =
    proveedorCode === 'fmvb' ? process.env.FMVB_CLUB_ID : proveedorCode === 'rfevb' ? process.env.RFEVB_CLUB_ID : undefined
  return idClub && proveedorCode ? urlEscudo(proveedorCode, idClub) : undefined
}
