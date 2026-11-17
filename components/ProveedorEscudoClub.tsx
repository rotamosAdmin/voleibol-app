'use client'

import { createContext, ReactNode, useContext } from 'react'

const ContextoEscudoClub = createContext<string | null>(null)

/**
 * Escudo del club (`clubes.escudo_url`) para los componentes cliente que lo
 * pintan en nuestro equipo cuando el organizador de su competición no trae
 * escudos (ADS, `proveedorUsaEscudoDelClub`): `useEscudoClub()`. La siembra
 * `app/layout.tsx` con `obtenerClubActual()`, y `WebPublicaClub` con el de
 * `datos.json`. Sin proveedor (tests de componentes sueltos), `null`: el
 * `Shield` neutro.
 */
export default function ProveedorEscudoClub({ url, children }: { url: string | null; children: ReactNode }) {
  return <ContextoEscudoClub.Provider value={url}>{children}</ContextoEscudoClub.Provider>
}

export function useEscudoClub(): string | null {
  return useContext(ContextoEscudoClub)
}
