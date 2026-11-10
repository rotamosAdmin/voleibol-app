'use client'

import { createContext, ReactNode, useContext, useMemo } from 'react'
import type { AnalisisRival } from '@/lib/partidos/analisisRival'
import type { ResultadosJornada } from '@/lib/partidos/resultadosCompeticion'
import type { FilaResultado } from '@/components/equipos/ListaResultadosEquipo'
import type { InformacionDeEquipo } from '@/lib/equipos/obtenerInformacionEquipo'

/** Carga el análisis del rival de un partido (`null` si no tiene competición sincronizada). */
export type CargarAnalisisRival = (partidoId: string) => Promise<AnalisisRival | null>

/** Feature #868: carga los resultados del resto de la jornada de un partido (`null` sin competición sincronizada o sin jornada). */
export type CargarResultadosJornada = (partidoId: string) => Promise<ResultadosJornada | null>

/** Feature #1066: carga la información de un equipo (`null` si no existe). */
export type CargarInformacionEquipo = (equipoId: string) => Promise<InformacionDeEquipo | null>

/**
 * Feature #1066: qué pasa al pulsar el nombre de NUESTRO equipo en la lista o el detalle de un
 * partido. En la app (`cargar` + `ruta`) abre un modal con la información básica y la
 * evolución mínima, con un enlace a la información completa en `ruta` (una por área:
 * `/entrenador/equipo`); en la web pública, que no tiene esa página, `ultimosResultados` abre
 * un modal solo con sus últimos resultados. Sin ninguno, no se puede pulsar.
 */
export type AperturaEquipo = {
  ruta?: string
  cargar?: CargarInformacionEquipo
  ultimosResultados?: (equipoId: string) => FilaResultado[]
}

type Cargadores = { analisis: CargarAnalisisRival; jornada: CargarResultadosJornada | null; equipo: AperturaEquipo | null }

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
  cargarEquipo,
  equipo,
  children,
}: {
  cargar: CargarAnalisisRival
  cargarJornada?: CargarResultadosJornada
  /** Feature #1066: junto con `equipo.ruta`, el nombre de nuestro equipo abre su información. */
  cargarEquipo?: CargarInformacionEquipo
  equipo?: Omit<AperturaEquipo, 'cargar'>
  children: ReactNode
}) {
  const valor = useMemo(
    () => ({ analisis: cargar, jornada: cargarJornada ?? null, equipo: equipo || cargarEquipo ? { ...equipo, cargar: cargarEquipo } : null }),
    [cargar, cargarJornada, cargarEquipo, equipo]
  )
  return <ContextoAnalisisRival.Provider value={valor}>{children}</ContextoAnalisisRival.Provider>
}

export function useCargarAnalisisRival(): CargarAnalisisRival | null {
  return useContext(ContextoAnalisisRival)?.analisis ?? null
}

export function useCargarResultadosJornada(): CargarResultadosJornada | null {
  return useContext(ContextoAnalisisRival)?.jornada ?? null
}

export function useAperturaEquipo(): AperturaEquipo | null {
  return useContext(ContextoAnalisisRival)?.equipo ?? null
}
