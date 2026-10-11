'use client'

import { useRouter } from 'next/navigation'
import { CalendarDays } from 'lucide-react'
import { CLASE_SELECT_FILTRO } from '@/components/ui/FilterBar'
import type { TemporadaResumen } from '@/lib/temporadas/datosTemporada'

/**
 * Selector de temporada de la cabecera de Temporadas (feature #749). Un
 * `<select>` nativo con la anatomía de los filtros de `FilterBar` y
 * `CalendarDays` delante, como el mockup: ningún componente existente es un
 * selector de navegación. Cada opción es solo el nombre de la temporada
 * (sin fechas ni estado: los muestra la franja de la temporada). Elegir una temporada solo navega a su ficha; no
 * la activa ni cambia su estado.
 */
export default function SelectorTemporada({
  temporadas,
  seleccionadaId,
}: {
  temporadas: TemporadaResumen[]
  seleccionadaId: string | null
}) {
  const router = useRouter()

  return (
    <div className="relative w-full sm:w-auto">
      <CalendarDays
        size={18}
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary"
        aria-hidden="true"
      />
      <select
        aria-label="Temporada"
        value={seleccionadaId ?? ''}
        onChange={(e) => router.push(`/admin/temporadas/${e.target.value}`)}
        className={`${CLASE_SELECT_FILTRO} w-full max-w-full pl-10 sm:w-auto`}
      >
        {!seleccionadaId && (
          <option value="" disabled>
            Elige una temporada
          </option>
        )}
        {temporadas.map((t) => (
          <option key={t.id} value={t.id}>
            {t.nombre}
          </option>
        ))}
      </select>
    </div>
  )
}
