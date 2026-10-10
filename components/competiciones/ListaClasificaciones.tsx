'use client'

import { useState } from 'react'
import { Trophy } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import { TablaClasificacionCompacta } from '@/components/deportista/ClasificacionCard'
import type { ClasificacionDeEquipo } from '@/lib/competiciones/obtenerClasificaciones'

type ListaClasificacionesProps = {
  /** `obtenerClasificaciones` de los equipos a mostrar; una tarjeta por competición. */
  clasificaciones: ClasificacionDeEquipo[]
  /** Nombre de cada equipo propio, para la lista de equipos y el rótulo "EQUIPO · competición" de su tarjeta. */
  equipos: { id: string; nombre: string }[]
  /** Descripción del `EmptyState` cuando no hay ninguna clasificación sincronizada. */
  descripcionVacia: string
}

/**
 * Pestaña Clasificación del módulo Partidos de Administración (feature
 * #704). Selección múltiple de equipos (decisión de la usuaria: Admin puede
 * ver varias clasificaciones a la vez; el entrenador, en la columna derecha
 * de Partidos, siempre de una en una). Sin píldoras (rechazadas por
 * "típicas"): a la izquierda, tarjeta "Equipos" con una casilla por equipo
 * (nombre y competición, filas separadas por línea de 1 px) y "Todos ·
 * Ninguno" en la cabecera; el primero marcado de entrada. A la derecha, una
 * tarjeta por competición marcada con su clasificación completa (todas las
 * filas, con escudo) en `TablaClasificacionCompacta`, la tabla de
 * Deportista; dos columnas en pantallas muy anchas.
 */
export default function ListaClasificaciones({ clasificaciones, equipos, descripcionVacia }: ListaClasificacionesProps) {
  const conClasificacion = equipos
    .filter((e) => clasificaciones.some((c) => c.equipoId === e.id))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  const [seleccionados, setSeleccionados] = useState<string[]>(conClasificacion[0] ? [conClasificacion[0].id] : [])

  if (conClasificacion.length === 0) {
    return <EmptyState icono={<Trophy size={32} className="text-club" />} titulo="Sin clasificación" descripcion={descripcionVacia} />
  }

  function conmutar(id: string) {
    setSeleccionados((actual) => (actual.includes(id) ? actual.filter((s) => s !== id) : [...actual, id]))
  }

  const competicionDe = (equipoId: string) =>
    clasificaciones
      .filter((c) => c.equipoId === equipoId)
      .map((c) => c.competicionEtiqueta)
      .join(' · ')

  const visibles = conClasificacion.flatMap((e) =>
    seleccionados.includes(e.id) ? clasificaciones.filter((c) => c.equipoId === e.id).map((c) => ({ ...c, equipoNombre: e.nombre })) : []
  )

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
      <fieldset className="min-w-0 rounded-lg border border-line bg-surface lg:sticky lg:top-4">
        <legend className="sr-only">Equipos de la clasificación</legend>
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <p className="font-body text-sm font-bold text-ink">
            Equipos{' '}
            <span className="font-normal text-text-secondary">
              ({seleccionados.length} de {conClasificacion.length})
            </span>
          </p>
          <p className="flex items-center gap-1.5 font-body text-xs font-medium">
            <button type="button" onClick={() => setSeleccionados(conClasificacion.map((e) => e.id))} className="text-club hover:underline">
              Todos
            </button>
            <span className="text-text-secondary" aria-hidden="true">
              ·
            </span>
            <button type="button" onClick={() => setSeleccionados([])} className="text-club hover:underline">
              Ninguno
            </button>
          </p>
        </div>
        <ul className="divide-y divide-line lg:max-h-[32rem] lg:overflow-y-auto">
          {conClasificacion.map((e) => (
            <li key={e.id}>
              <label className="flex cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-marfil">
                <input
                  type="checkbox"
                  checked={seleccionados.includes(e.id)}
                  onChange={() => conmutar(e.id)}
                  className="h-4 w-4 shrink-0 accent-club"
                />
                <span className="min-w-0">
                  <span className="block truncate font-body text-sm font-medium text-ink">{e.nombre}</span>
                  <span className="block truncate font-body text-xs text-text-secondary">{competicionDe(e.id)}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      {visibles.length === 0 ? (
        <div className="rounded-lg border border-line bg-surface p-6">
          <EmptyState
            compacta
            icono={<Trophy size={32} className="text-club" />}
            titulo="Ningún equipo seleccionado"
            descripcion="Marca uno o varios equipos para ver su clasificación."
          />
        </div>
      ) : (
        <div className="grid min-w-0 items-start gap-6 2xl:grid-cols-2">
          {visibles.map((c) => (
            <section key={c.competicionId} className="min-w-0 rounded-lg border border-line bg-surface p-4 md:p-6">
              <div className="flex items-center gap-3 pb-4">
                <Trophy size={28} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
                <h2 className="min-w-0 font-body text-sm text-text-secondary">
                  <span className="font-display font-semibold uppercase tracking-wide text-ink">{c.equipoNombre}</span>
                  {' · '}
                  {c.competicionEtiqueta}
                </h2>
              </div>
              <TablaClasificacionCompacta filas={c.filas} equipoPropioId={c.equipoId} />
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
