'use client'

import { CalendarDays } from 'lucide-react'
import CalendarioPartidosCard from '@/components/deportista/CalendarioPartidosCard'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'

type ProximosPartidosEntrenadorProps = {
  /** Calendario completo de todos los equipos del entrenador (`obtenerDashboardEntrenador().proximosPartidos`). */
  partidos: PartidoCalendarioDeportista[]
}

/** Filas visibles en la tarjeta (mockup); "Ver todas" muestra el calendario completo. */
const FILAS_VISIBLES = 2

/**
 * Bloque "Próximos partidos" del nuevo dashboard de Entrenador (issue #532,
 * mockup public/components/proximosPartidosEntrenador.png). Entrega aislada,
 * igual que `ClasificacionEntrenador`: la monta la issue #525.
 *
 * Reutiliza tal cual la tarjeta de Deportista (`CalendarioPartidosCard`) —
 * mismas filas, mismo "Ver todas" (`DetalleCalendarioPartidosModal`) y mismo
 * respaldo a resultados ya jugados si no hay próximos (decisión explícita
 * del usuario) — con los partidos de todos los equipos del entrenador
 * (primer o segundo entrenador), en orden cronológico. Sin selector de
 * equipo: no consume el filtro compartido de Mis equipos/Asistencia/
 * Clasificación. El detalle de un partido futuro se abre sin "¿Asistirás?"
 * (`sinAsistencia`). Ver docs/DESIGN.md §"ProximosPartidosEntrenador".
 */
export default function ProximosPartidosEntrenador({ partidos }: ProximosPartidosEntrenadorProps) {
  return (
    <CalendarioPartidosCard
      partidos={partidos}
      titulo="Próximos partidos"
      icono={<CalendarDays size={22} strokeWidth={1.75} />}
      limite={FILAS_VISIBLES}
      textoVerTodos="Ver todas"
      sinAsistencia
    />
  )
}
