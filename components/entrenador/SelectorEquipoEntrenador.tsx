'use client'

import type { EquipoConDetalleEntrenador } from '@/lib/entrenador/obtenerMisEquiposEntrenador'

const TODOS = ''

type SelectorEquipoEntrenadorProps = {
  id: string
  equipos: EquipoConDetalleEntrenador[]
  /** Filtro compartido del Dashboard (Mis equipos ↔ Asistencia ↔ Clasificación); `null` = "Todos los equipos". */
  equipoSeleccionadoId: string | null
  onSeleccionar: (equipoId: string | null) => void
}

/**
 * Desplegable "Todos los equipos" + uno por equipo del filtro compartido
 * del dashboard de Entrenador — extraído de `AsistenciaEquipoEntrenador`
 * (issue #530) al reutilizarlo `ClasificacionEntrenador` (issue #531).
 * `<select>` nativo con el mismo estilo que `FilterBar`. Quien lo monta
 * decide si mostrarlo (solo con más de un equipo).
 */
export default function SelectorEquipoEntrenador({ id, equipos, equipoSeleccionadoId, onSeleccionar }: SelectorEquipoEntrenadorProps) {
  return (
    <select
      id={id}
      aria-label="Filtrar por equipo"
      value={equipoSeleccionadoId ?? TODOS}
      onChange={(e) => onSeleccionar(e.target.value === TODOS ? null : e.target.value)}
      className="h-10 min-w-0 rounded-lg border border-line bg-surface px-3 font-body text-sm text-ink focus:border-club focus:outline-none"
    >
      <option value={TODOS}>Todos los equipos</option>
      {equipos.map((e) => (
        <option key={e.id} value={e.id}>
          {e.nombre}
        </option>
      ))}
    </select>
  )
}
