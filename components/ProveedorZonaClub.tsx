'use client'

import { createContext, ReactNode, useContext } from 'react'
import { ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'

const ContextoZonaClub = createContext<string>(ZONA_HORARIA_POR_DEFECTO)

/**
 * Zona horaria del club (Ajustes › General) para los componentes cliente que
 * formatean fechas (lib/formatoFecha.ts) o calculan el día de hoy
 * (lib/zonaHoraria.ts). La siembra `app/layout.tsx` con
 * `obtenerClubActual()`, y `WebPublicaClub` con la de `datos.json`. Sin
 * proveedor (tests de componentes sueltos), la zona por defecto.
 */
export default function ProveedorZonaClub({ zona, children }: { zona: string; children: ReactNode }) {
  return <ContextoZonaClub.Provider value={zona}>{children}</ContextoZonaClub.Provider>
}

export function useZonaClub(): string {
  return useContext(ContextoZonaClub)
}
