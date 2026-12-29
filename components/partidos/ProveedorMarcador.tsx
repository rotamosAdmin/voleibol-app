'use client'

import { createContext, ReactNode, useContext, useMemo } from 'react'
import type { ResultadoAnotarPartido, SituacionMarcador } from '@/lib/actions/marcador'
import type { CronologiaPartido } from '@/lib/marcador/cronologia'

export type AccesoMarcador = {
  consultar: (partidoId: string) => Promise<SituacionMarcador>
  anotar: (partidoId: string) => Promise<ResultadoAnotarPartido>
  /** Feature #1110: pone al día los partidos que se estaban anotando. */
  recoger: (partidoIds: string[]) => Promise<void>
}

export type CargarCronologia = (partidoId: string) => Promise<CronologiaPartido | null>

const ContextoMarcador = createContext<{ acceso: AccesoMarcador | null; cronologia: CargarCronologia } | null>(null)

type ProveedorMarcadorProps = AccesoMarcador & {
  /** Feature #1110: lo ya guardado se ve también con el marcador desactivado. */
  cronologia: CargarCronologia
  /** `marcadorDisponible()`: sin él no hay botones ni consultas. */
  disponible: boolean
  children: ReactNode
}

/**
 * Feature #1109: las Server Actions del marcador en directo para
 * `AccionesMarcador`, `RecogidaMarcador` y `EnlaceCronologia`, que se montan
 * en los detalles y listas de partidos de todas las áreas. Lo pone
 * `LayoutArea`. Un componente compartido con la web pública no puede importar
 * las acciones (bugfix #802): allí no hay proveedor y no sale nada.
 */
export default function ProveedorMarcador({ consultar, anotar, recoger, cronologia, disponible, children }: ProveedorMarcadorProps) {
  const valor = useMemo(
    () => ({ acceso: disponible ? { consultar, anotar, recoger } : null, cronologia }),
    [consultar, anotar, recoger, cronologia, disponible]
  )
  return <ContextoMarcador.Provider value={valor}>{children}</ContextoMarcador.Provider>
}

export function useMarcador(): AccesoMarcador | null {
  return useContext(ContextoMarcador)?.acceso ?? null
}

export function useCargarCronologia(): CargarCronologia | null {
  return useContext(ContextoMarcador)?.cronologia ?? null
}
