'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Trophy } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import { TablaClasificacionCompacta } from '@/components/deportista/ClasificacionCard'
import type { ClasificacionDeEquipo } from '@/lib/competiciones/obtenerClasificaciones'

type PanelClasificacionPartidosProps = {
  /** `obtenerClasificaciones` de los equipos del módulo. */
  clasificaciones: ClasificacionDeEquipo[]
  /** Nombre de cada equipo propio (opciones del selector y rótulo). */
  equipos: { id: string; nombre: string }[]
  /** Filtro "Equipo" de la barra superior: con un equipo elegido, se muestra el suyo sin selector. `null` = Todos. */
  equipoFiltrado: string | null
  /** Enlace "Ver clasificación completa" (Admin, pestaña Clasificación); sin él, no se pinta. */
  hrefCompleta?: string
}

/**
 * Columna derecha del módulo Partidos (feature #704, mockup
 * `Partidos_Entrenador_Desktop.png`): la clasificación de un equipo, siempre
 * de una en una. Con el filtro "Equipo" en Todos y más de un equipo con
 * clasificación, un selector elige cuál (por defecto el primero por
 * nombre); con un equipo filtrado, o uno solo, se muestra directamente. Un
 * equipo en varias competiciones muestra la primera, como en Deportista.
 */
export default function PanelClasificacionPartidos({ clasificaciones, equipos, equipoFiltrado, hrefCompleta }: PanelClasificacionPartidosProps) {
  const nombres = new Map(equipos.map((e) => [e.id, e.nombre]))
  const conClasificacion = equipos
    .filter((e) => clasificaciones.some((c) => c.equipoId === e.id))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  const [elegido, setElegido] = useState<string | null>(null)

  const equipoId = equipoFiltrado ?? (elegido && conClasificacion.some((e) => e.id === elegido) ? elegido : conClasificacion[0]?.id ?? null)
  const clasificacion = clasificaciones.find((c) => c.equipoId === equipoId) ?? null
  const conSelector = equipoFiltrado === null && conClasificacion.length > 1

  return (
    <section className="min-w-0 rounded-lg border border-line bg-surface p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div className="flex items-center gap-3">
          <Trophy size={28} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
          <h2 className="font-body text-base font-bold text-ink">Clasificación</h2>
        </div>
        {hrefCompleta && (
          <Link href={hrefCompleta} className="flex items-center gap-1 font-body text-xs font-medium text-club hover:underline">
            Ver clasificación completa
            <ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />
          </Link>
        )}
      </div>

      {conSelector && (
        <select
          aria-label="Equipo de la clasificación"
          value={equipoId ?? ''}
          onChange={(e) => setElegido(e.target.value)}
          className="mb-4 h-10 w-full rounded-lg border border-line bg-surface px-3 font-body text-sm text-ink focus:border-club focus:outline-none"
        >
          {conClasificacion.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nombre}
            </option>
          ))}
        </select>
      )}

      {clasificacion ? (
        <>
          <p className="pb-3 font-body text-sm text-text-secondary">
            <span className="font-display font-semibold uppercase tracking-wide text-ink">{nombres.get(clasificacion.equipoId) ?? 'Equipo'}</span>
            {' · '}
            {clasificacion.competicionEtiqueta}
          </p>
          <TablaClasificacionCompacta filas={clasificacion.filas} equipoPropioId={clasificacion.equipoId} />
        </>
      ) : (
        <EmptyState
          compacta
          icono={<Trophy size={32} className="text-club" />}
          titulo="Sin clasificación"
          descripcion={equipoFiltrado ? 'Este equipo no tiene todavía clasificación sincronizada.' : 'Todavía no hay datos de clasificación.'}
        />
      )}
    </section>
  )
}
