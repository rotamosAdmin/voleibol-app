'use client'

import { createContext, ReactNode, useContext } from 'react'
import type { AnalisisRival } from '@/lib/partidos/analisisRival'

/** Carga el análisis del rival de un partido (`null` si no tiene competición sincronizada). */
export type CargarAnalisisRival = (partidoId: string) => Promise<AnalisisRival | null>

const ContextoAnalisisRival = createContext<CargarAnalisisRival | null>(null)

/**
 * Feature #799: de dónde sale el análisis del rival que abren los detalles
 * de partido (`EquipoDetallePartido`), que se montan en muchas pantallas de
 * las cuatro áreas y de la web pública. En la app es la Server Action
 * `obtenerAnalisisRivalAction` (la pasa cada layout); en la web pública, un
 * cálculo sobre `datos.json` — un componente compartido no puede importar
 * la Server Action sin romper la exportación estática (bugfix #802). Sin
 * proveedor, el rival no se puede pulsar.
 */
export default function ProveedorAnalisisRival({ cargar, children }: { cargar: CargarAnalisisRival; children: ReactNode }) {
  return <ContextoAnalisisRival.Provider value={cargar}>{children}</ContextoAnalisisRival.Provider>
}

export function useCargarAnalisisRival(): CargarAnalisisRival | null {
  return useContext(ContextoAnalisisRival)
}
