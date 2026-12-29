'use client'

import { createContext, ReactNode, useContext, useMemo } from 'react'
import type { ResultadoAnotarPartido, SituacionMarcador } from '@/lib/actions/marcador'

export type AccesoMarcador = {
  consultar: (partidoId: string) => Promise<SituacionMarcador>
  anotar: (partidoId: string) => Promise<ResultadoAnotarPartido>
}

const ContextoMarcador = createContext<AccesoMarcador | null>(null)

/**
 * Feature #1109: las Server Actions del marcador en directo para
 * `AccionesMarcador`, que se monta en los detalles de partido de todas las
 * áreas. Lo pone `LayoutArea` solo si el club tiene el marcador disponible
 * (`marcadorDisponible()`): sin él no hay botones ni consultas. Un componente
 * compartido con la web pública no puede importar las acciones (bugfix #802).
 */
export default function ProveedorMarcador({ consultar, anotar, children }: AccesoMarcador & { children: ReactNode }) {
  const valor = useMemo(() => ({ consultar, anotar }), [consultar, anotar])
  return <ContextoMarcador.Provider value={valor}>{children}</ContextoMarcador.Provider>
}

export function useMarcador(): AccesoMarcador | null {
  return useContext(ContextoMarcador)
}
