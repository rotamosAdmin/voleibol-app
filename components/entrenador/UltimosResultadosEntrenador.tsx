'use client'

import { History } from 'lucide-react'
import CalendarioPartidosCard from '@/components/deportista/CalendarioPartidosCard'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'

type UltimosResultadosEntrenadorProps = {
  /** Calendario completo de todos los equipos del entrenador (`obtenerDashboardEntrenador().proximosPartidos`). */
  partidos: PartidoCalendarioDeportista[]
}

/** Altura reservada en filas, la misma que "Últimos resultados" en el dashboard de Deportista. */
const FILAS_MINIMAS = 3

/**
 * Bloque "Últimos resultados" del nuevo dashboard de Entrenador (issue #547,
 * sin mockup propio). Entrega aislada, igual que `ProximosPartidosEntrenador`:
 * la monta la issue #525.
 *
 * Reutiliza tal cual la tarjeta "Últimos resultados" de Deportista
 * (`CalendarioPartidosCard` con `soloResultados`, icono `History`) — misma
 * fila (jornada, equipo vs rival, sets, desglose por set, badge de tipo de
 * competición), mismo "Ver todos" (`DetalleCalendarioPartidosModal` solo con
 * resultados) y mismo detalle (`DetallePartidoJugadoModal`, con instalación)
 * — con los partidos ya jugados de todos los equipos del entrenador (primer o
 * segundo entrenador), del más reciente al más antiguo. Sin selector de
 * equipo: no consume el filtro compartido de Mis equipos/Asistencia/
 * Clasificación. Ver docs/DESIGN.md §"UltimosResultadosEntrenador".
 */
export default function UltimosResultadosEntrenador({ partidos }: UltimosResultadosEntrenadorProps) {
  return (
    <CalendarioPartidosCard
      partidos={partidos}
      titulo="Últimos resultados"
      icono={<History size={22} strokeWidth={1.75} />}
      soloResultados
      filasMinimas={FILAS_MINIMAS}
    />
  )
}
