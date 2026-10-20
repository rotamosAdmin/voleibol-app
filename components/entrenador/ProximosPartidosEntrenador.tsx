'use client'

import { CalendarDays } from 'lucide-react'
import CalendarioPartidosCard from '@/components/deportista/CalendarioPartidosCard'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import type { ConvocatoriaPartido, DeportistaOtroEquipo, ResultadoGuardarConvocatoria } from '@/lib/entrenador/convocatoriaPartido'
import ConvocatoriaPartidoEntrenador from './ConvocatoriaPartidoEntrenador'

type ProximosPartidosEntrenadorProps = {
  /** Calendario completo de todos los equipos del entrenador (`obtenerDashboardEntrenador().proximosPartidos`). */
  partidos: PartidoCalendarioDeportista[]
  /** Feature #546: Server Actions de la convocatoria (app/entrenador/actions.ts). Sin ellas, el detalle no la muestra. */
  onCargarConvocatoria?: (partidoId: string) => Promise<ConvocatoriaPartido | null>
  onGuardarConvocatoria?: (partidoId: string, personaIds: string[]) => Promise<ResultadoGuardarConvocatoria>
  /** Feature #630: `onBuscarOtrosEquipos` de `ConvocatoriaPartidoEntrenador`. */
  onBuscarOtrosEquiposConvocatoria?: (partidoId: string) => Promise<DeportistaOtroEquipo[] | null>
}

/** Filas visibles en la tarjeta (mockup); "Ver todas" muestra el calendario completo. */
const FILAS_VISIBLES = 2

/**
 * Bloque "Próximos partidos" del nuevo dashboard de Entrenador (issue #532,
 * mockup docs/mockups/components/proximosPartidosEntrenador.png). Entrega aislada,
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
 *
 * Feature #546: en su lugar, el detalle de un partido futuro lleva la
 * convocatoria (`ConvocatoriaPartidoEntrenador`), también desde "Ver todas".
 */
export default function ProximosPartidosEntrenador({
  partidos,
  onCargarConvocatoria,
  onGuardarConvocatoria,
  onBuscarOtrosEquiposConvocatoria,
}: ProximosPartidosEntrenadorProps) {
  return (
    <CalendarioPartidosCard
      partidos={partidos}
      titulo="Próximos partidos"
      icono={<CalendarDays size={22} strokeWidth={1.75} />}
      limite={FILAS_VISIBLES}
      textoVerTodos="Ver todas"
      sinAsistencia
      pieDetalleProximo={
        onCargarConvocatoria && onGuardarConvocatoria
          ? (partido) => (
              <ConvocatoriaPartidoEntrenador
                key={partido.id}
                partidoId={partido.id}
                onCargar={onCargarConvocatoria}
                onGuardar={onGuardarConvocatoria}
                onBuscarOtrosEquipos={onBuscarOtrosEquiposConvocatoria}
              />
            )
          : undefined
      }
    />
  )
}
