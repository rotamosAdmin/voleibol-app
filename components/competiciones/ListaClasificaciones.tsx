'use client'

import { useState } from 'react'
import { Trophy } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import PanelFiltrosMovil, { BarraFiltrosMovil } from '@/components/ui/PanelFiltrosMovil'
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
 * Deportista, `expandida` (feature #742: todas las columnas y leyenda; ya
 * no va a dos columnas en pantallas muy anchas, no cabrían).
 *
 * En móvil (feature #743), en vez de la tarjeta "Equipos", la barra
 * plegada "Equipos (k de N)" de los filtros de Partidos (#741), que abre la
 * misma lista en un `PanelFiltrosMovil`; la selección del panel es
 * provisional hasta "Aplicar".
 */
export default function ListaClasificaciones({ clasificaciones, equipos, descripcionVacia }: ListaClasificacionesProps) {
  const conClasificacion = equipos
    .filter((e) => clasificaciones.some((c) => c.equipoId === e.id))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  const [seleccionados, setSeleccionados] = useState<string[]>(conClasificacion[0] ? [conClasificacion[0].id] : [])
  /** Selección provisional del panel móvil; `null` = cerrado. */
  const [borrador, setBorrador] = useState<string[] | null>(null)

  if (conClasificacion.length === 0) {
    return <EmptyState icono={<Trophy size={32} className="text-club" />} titulo="Sin clasificación" descripcion={descripcionVacia} />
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
      <div className="min-w-0 lg:sticky lg:top-4">
        <div className="hidden md:block">
          <ListaEquipos equipos={conClasificacion} seleccionados={seleccionados} onCambiar={setSeleccionados} competicionDe={competicionDe} limitarAltura />
        </div>
        <div className="md:hidden">
          <BarraFiltrosMovil texto={`Equipos (${seleccionados.length} de ${conClasificacion.length})`} onAbrir={() => setBorrador(seleccionados)} />
        </div>
      </div>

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
        <div className="grid min-w-0 items-start gap-6">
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
              <TablaClasificacionCompacta filas={c.filas} equipoPropioId={c.equipoId} expandida />
            </section>
          ))}
        </div>
      )}

      {borrador && (
        <PanelFiltrosMovil
          titulo="Equipos"
          onCerrar={() => setBorrador(null)}
          onAplicar={() => {
            setSeleccionados(borrador)
            setBorrador(null)
          }}
        >
          <ListaEquipos equipos={conClasificacion} seleccionados={borrador} onCambiar={setBorrador} competicionDe={competicionDe} />
        </PanelFiltrosMovil>
      )}
    </div>
  )
}

type ListaEquiposProps = {
  equipos: { id: string; nombre: string }[]
  seleccionados: string[]
  onCambiar: (seleccionados: string[]) => void
  competicionDe: (equipoId: string) => string
  /** Escritorio: la lista se desplaza a partir de 32rem; en el panel móvil se desplaza el propio panel. */
  limitarAltura?: boolean
}

/** Tarjeta "Equipos": una casilla por equipo y "Todos · Ninguno" (escritorio y panel móvil). */
function ListaEquipos({ equipos, seleccionados, onCambiar, competicionDe, limitarAltura = false }: ListaEquiposProps) {
  function conmutar(id: string) {
    onCambiar(seleccionados.includes(id) ? seleccionados.filter((s) => s !== id) : [...seleccionados, id])
  }

  return (
    <fieldset className="min-w-0 rounded-lg border border-line bg-surface">
      <legend className="sr-only">Equipos de la clasificación</legend>
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <p className="font-body text-sm font-bold text-ink">
          Equipos{' '}
          <span className="font-normal text-text-secondary">
            ({seleccionados.length} de {equipos.length})
          </span>
        </p>
        <p className="flex items-center gap-1.5 font-body text-xs font-medium">
          <button type="button" onClick={() => onCambiar(equipos.map((e) => e.id))} className="text-club hover:underline">
            Todos
          </button>
          <span className="text-text-secondary" aria-hidden="true">
            ·
          </span>
          <button type="button" onClick={() => onCambiar([])} className="text-club hover:underline">
            Ninguno
          </button>
        </p>
      </div>
      <ul className={`divide-y divide-line ${limitarAltura ? 'lg:max-h-[32rem] lg:overflow-y-auto' : ''}`}>
        {equipos.map((e) => (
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
  )
}
