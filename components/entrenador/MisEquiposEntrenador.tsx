'use client'

import { useState } from 'react'
import { ArrowRight, ChevronRight, Users } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import Modal from '@/components/ui/Modal'
import { EscudoMiEquipo } from '@/components/deportista/MiEquipoCard'
import DetalleMiEquipoModal from '@/components/deportista/DetalleMiEquipoModal'
import { CATEGORIAS, etiquetaDe } from '@/lib/clasificacionEquipos'
import type { EquipoConDetalleEntrenador } from '@/lib/entrenador/obtenerMisEquiposEntrenador'
import type { MiEquipoDeportista } from '@/lib/deportista/obtenerMiEquipoDeportista'

type MisEquiposEntrenadorProps = {
  /** Ya ordenados por nombre (`obtenerMisEquiposEntrenador`). */
  equipos: EquipoConDetalleEntrenador[]
  /** Filtro compartido del Dashboard (Mis equipos ↔ Asistencia ↔ Clasificación); `null` = "Todos los equipos". */
  equipoSeleccionadoId: string | null
  onSeleccionar: (equipoId: string | null) => void
  /** Server Action `cargarDetalleEquipoEntrenador` (app/entrenador/actions.ts); `null` si el equipo no es suyo. */
  onCargarDetalle: (equipoId: string) => Promise<MiEquipoDeportista | null>
}

/** Tarjetas visibles en el bloque — las 3 del mockup; el resto, en la lista de "Ver todos". */
const MAX_TARJETAS = 3

function subtituloDe(equipo: EquipoConDetalleEntrenador): string {
  return [etiquetaDe(CATEGORIAS, equipo.categoria), equipo.grupo].filter(Boolean).join(' · ')
}

function etiquetaJugadoras(n: number): string {
  return `${n} ${n === 1 ? 'jugadora' : 'jugadoras'}`
}

/**
 * Bloque "Mis equipos" del nuevo dashboard de Entrenador (issue #529,
 * mockup docs/mockups/components/misEquiposEntrenador.png). Entrega aislada, igual
 * que `BloqueHoyEntrenador`/`MensajeEntrenadorEditable`/
 * `BloqueOperacionesAvisos`: la monta la issue #525, que es quien guarda el
 * filtro de equipo compartido con Asistencia (#530) y Clasificación (#531) —
 * este componente solo lo muestra y lo cambia (`equipoSeleccionadoId`/
 * `onSeleccionar`).
 *
 * Interacción (decisión explícita del usuario):
 * - Pulsar una tarjeta la selecciona como filtro; pulsar la ya seleccionada
 *   vuelve a "Todos los equipos" (`null`, estado inicial). Sin chip ni
 *   selector propio de "Todos": el mockup no lo muestra.
 * - El chevron `›` de la tarjeta abre el detalle del equipo, que reutiliza
 *   `DetalleMiEquipoModal` de la vista Deportista (jugadoras con dorsal y
 *   posición, cuerpo técnico, información), cargado bajo demanda.
 * - Cabecera: "Ver todos" con varios equipos (lista completa en un `Modal`,
 *   con el mismo gesto seleccionar/detalle por fila); "Ver equipo" con uno
 *   solo (abre directamente su detalle).
 *
 * Solo caben `MAX_TARJETAS` tarjetas; si el equipo seleccionado quedaría
 * fuera, ocupa la última posición para que el filtro activo siempre se vea.
 * Ver docs/DESIGN.md §"MisEquiposEntrenador".
 */
export default function MisEquiposEntrenador({ equipos, equipoSeleccionadoId, onSeleccionar, onCargarDetalle }: MisEquiposEntrenadorProps) {
  const [listaAbierta, setListaAbierta] = useState(false)
  const [detalle, setDetalle] = useState<MiEquipoDeportista | null>(null)
  const [cargandoId, setCargandoId] = useState<string | null>(null)

  function alternarSeleccion(equipoId: string) {
    onSeleccionar(equipoId === equipoSeleccionadoId ? null : equipoId)
  }

  async function abrirDetalle(equipoId: string) {
    setCargandoId(equipoId)
    try {
      const datos = await onCargarDetalle(equipoId)
      if (datos) {
        setListaAbierta(false)
        setDetalle(datos)
      }
    } finally {
      setCargandoId(null)
    }
  }

  const seleccionadoOculto =
    equipoSeleccionadoId !== null && equipos.findIndex((e) => e.id === equipoSeleccionadoId) >= MAX_TARJETAS
  const visibles = seleccionadoOculto
    ? [...equipos.slice(0, MAX_TARJETAS - 1), equipos.find((e) => e.id === equipoSeleccionadoId)!]
    : equipos.slice(0, MAX_TARJETAS)

  return (
    <div className="rounded-lg border border-line bg-surface p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div className="flex items-center gap-3">
          <Users size={28} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
          <h3 className="font-body text-base font-bold text-ink">Mis equipos</h3>
        </div>
        {equipos.length > 0 && (
          // min-h-11: área táctil ≥44px (issue #399).
          <button
            type="button"
            onClick={() => (equipos.length === 1 ? abrirDetalle(equipos[0].id) : setListaAbierta(true))}
            className="flex min-h-11 items-center gap-1 font-body text-sm font-medium text-club hover:underline"
          >
            {equipos.length === 1 ? 'Ver equipo' : 'Ver todos'}
            <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
      </div>

      {equipos.length === 0 ? (
        <EmptyState
          compacta
          icono={<Users size={32} strokeWidth={1.75} className="text-club" />}
          titulo="Sin equipos asignados"
          descripcion="Todavía no eres entrenador/a principal ni secundario/a de ningún equipo."
        />
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {visibles.map((equipo) => (
            <TarjetaEquipo
              key={equipo.id}
              equipo={equipo}
              seleccionado={equipo.id === equipoSeleccionadoId}
              cargando={cargandoId === equipo.id}
              onSeleccionar={() => alternarSeleccion(equipo.id)}
              onAbrirDetalle={() => abrirDetalle(equipo.id)}
            />
          ))}
        </div>
      )}

      {listaAbierta && (
        <Modal titulo="Mis equipos" onCerrar={() => setListaAbierta(false)} ancho="md" conCerrar>
          <div className="flex max-h-96 flex-col gap-2 overflow-y-auto">
            {equipos.map((equipo) => (
              <FilaEquipo
                key={equipo.id}
                equipo={equipo}
                seleccionado={equipo.id === equipoSeleccionadoId}
                cargando={cargandoId === equipo.id}
                onSeleccionar={() => {
                  alternarSeleccion(equipo.id)
                  setListaAbierta(false)
                }}
                onAbrirDetalle={() => abrirDetalle(equipo.id)}
              />
            ))}
          </div>
        </Modal>
      )}

      {detalle && <DetalleMiEquipoModal equipo={detalle} onCerrar={() => setDetalle(null)} />}
    </div>
  )
}

type ElementoEquipoProps = {
  equipo: EquipoConDetalleEntrenador
  seleccionado: boolean
  cargando: boolean
  onSeleccionar: () => void
  onAbrirDetalle: () => void
}

function clasesSeleccion(seleccionado: boolean): string {
  return seleccionado ? 'border-club bg-club/5' : 'border-line bg-surface hover:bg-marfil'
}

/**
 * Tarjeta del mockup: escudo arriba a la izquierda, chevron arriba a la
 * derecha, nombre, "Categoría · Grupo" y nº de jugadoras. Dos botones
 * hermanos (no anidados): la tarjeta entera selecciona y el chevron,
 * superpuesto en su esquina, abre el detalle.
 */
function TarjetaEquipo({ equipo, seleccionado, cargando, onSeleccionar, onAbrirDetalle }: ElementoEquipoProps) {
  return (
    <div className={`relative min-w-0 rounded-lg border ${clasesSeleccion(seleccionado)}`}>
      <button
        type="button"
        aria-pressed={seleccionado}
        onClick={onSeleccionar}
        className="flex w-full min-w-0 flex-col gap-2 p-3 text-left"
      >
        <EscudoMiEquipo escudoUrl={equipo.escudoUrl} tamano="tarjeta" />
        <span className="min-w-0">
          <span className="block truncate font-body text-sm font-bold text-ink">{equipo.nombre}</span>
          <span className="block truncate font-body text-xs text-text-secondary">{subtituloDe(equipo)}</span>
        </span>
        <span className="flex items-center gap-1.5 font-body text-xs text-text-secondary">
          <Users size={14} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
          {etiquetaJugadoras(equipo.deportistasActivos)}
        </span>
      </button>
      <BotonDetalle nombre={equipo.nombre} cargando={cargando} onClick={onAbrirDetalle} className="absolute right-0 top-0" />
    </div>
  )
}

/** Fila de la lista "Ver todos" — misma información que la tarjeta, en horizontal (pantalla "Mis equipos" del mockup móvil). */
function FilaEquipo({ equipo, seleccionado, cargando, onSeleccionar, onAbrirDetalle }: ElementoEquipoProps) {
  return (
    <div className={`flex items-center rounded-lg border ${clasesSeleccion(seleccionado)}`}>
      <button
        type="button"
        aria-pressed={seleccionado}
        onClick={onSeleccionar}
        className="flex min-w-0 flex-1 items-center gap-3 p-3 text-left"
      >
        <EscudoMiEquipo escudoUrl={equipo.escudoUrl} tamano="tarjeta" />
        <span className="min-w-0">
          <span className="block truncate font-body text-sm font-bold text-ink">{equipo.nombre}</span>
          <span className="block truncate font-body text-xs text-text-secondary">{subtituloDe(equipo)}</span>
          <span className="mt-1 flex items-center gap-1.5 font-body text-xs text-text-secondary">
            <Users size={14} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
            {etiquetaJugadoras(equipo.deportistasActivos)}
          </span>
        </span>
      </button>
      <BotonDetalle nombre={equipo.nombre} cargando={cargando} onClick={onAbrirDetalle} />
    </div>
  )
}

function BotonDetalle({ nombre, cargando, onClick, className = '' }: { nombre: string; cargando: boolean; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={cargando}
      aria-label={`Ver detalle de ${nombre}`}
      className={`flex min-h-11 min-w-11 shrink-0 items-center justify-center text-text-secondary hover:text-club disabled:opacity-50 ${className}`}
    >
      <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
    </button>
  )
}
