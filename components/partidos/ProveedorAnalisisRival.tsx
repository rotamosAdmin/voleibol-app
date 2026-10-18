'use client'

import { createContext, ReactNode, useContext, useMemo } from 'react'
import type { AnalisisRival } from '@/lib/partidos/analisisRival'
import type { ResultadosJornada } from '@/lib/partidos/resultadosCompeticion'

/** Carga el análisis del rival de un partido (`null` si no tiene competición sincronizada). */
export type CargarAnalisisRival = (partidoId: string) => Promise<AnalisisRival | null>

/** Feature #868: carga los resultados del resto de la jornada de un partido (`null` sin competición sincronizada o sin jornada). */
export type CargarResultadosJornada = (partidoId: string) => Promise<ResultadosJornada | null>

type Cargadores = { analisis: CargarAnalisisRival; jornada: CargarResultadosJornada | null }

const ContextoAnalisisRival = createContext<Cargadores | null>(null)

/**
 * Feature #799: de dónde sale el análisis del rival que abren los detalles
 * de partido (`EquipoDetallePartido`), que se montan en muchas pantallas de
 * las cuatro áreas y de la web pública. En la app es la Server Action
 * `obtenerAnalisisRivalAction` (la pasa cada layout); en la web pública, un
 * cálculo sobre `datos.json` — un componente compartido no puede importar
 * la Server Action sin romper la exportación estática (bugfix #802). Sin
 * proveedor, el rival no se puede pulsar.
 *
 * Feature #868: lo mismo para los resultados del resto de la jornada
 * (`cargarJornada`, `obtenerResultadosJornadaAction` en la app): sin él, el
 * detalle de un partido jugado no ofrece el enlace.
 */
export default function ProveedorAnalisisRival({
  cargar,
  cargarJornada,
  children,
}: {
  cargar: CargarAnalisisRival
  cargarJornada?: CargarResultadosJornada
  children: ReactNode
}) {
  const valor = useMemo(() => ({ analisis: cargar, jornada: cargarJornada ?? null }), [cargar, cargarJornada])
  return <ContextoAnalisisRival.Provider value={valor}>{children}</ContextoAnalisisRival.Provider>
}

export function useCargarAnalisisRival(): CargarAnalisisRival | null {
  return useContext(ContextoAnalisisRival)?.analisis ?? null
}

export function useCargarResultadosJornada(): CargarResultadosJornada | null {
  return useContext(ContextoAnalisisRival)?.jornada ?? null
}
