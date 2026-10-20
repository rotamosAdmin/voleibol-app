'use client'

import { useState } from 'react'
import { ArrowRight, Trophy } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import { TablaClasificacionCompacta, filasDestacadas } from '@/components/deportista/ClasificacionCard'
import DetalleClasificacionModal from '@/components/deportista/DetalleClasificacionModal'
import type { ClasificacionDeEquipo } from '@/lib/competiciones/obtenerClasificaciones'
import type { ResultadosDeEquipo } from '@/lib/competiciones/obtenerResultados'
import type { EquipoConDetalleEntrenador } from '@/lib/entrenador/obtenerMisEquiposEntrenador'
import SelectorEquipoEntrenador from './SelectorEquipoEntrenador'

type ClasificacionEntrenadorProps = {
  /** `obtenerClasificaciones` de todos los equipos del entrenador — el filtro se aplica aquí. */
  clasificaciones: ClasificacionDeEquipo[]
  /** `obtenerResultados` de todos los equipos del entrenador, para la pestaña "Resultados" del detalle. */
  resultados: ResultadosDeEquipo[]
  /** Los mismos que `MisEquiposEntrenador`, ya ordenados por nombre: opciones del selector y equipo por defecto. */
  equipos: EquipoConDetalleEntrenador[]
  /** Filtro compartido del Dashboard (Mis equipos ↔ Asistencia ↔ Clasificación); `null` = "Todos los equipos". */
  equipoSeleccionadoId: string | null
  onSeleccionar: (equipoId: string | null) => void
}

/** Filas del mockup; si el equipo propio queda fuera, se añade detrás (`filasDestacadas`). */
const FILAS_VISIBLES = 5

/**
 * Bloque "Clasificación" del nuevo dashboard de Entrenador (issue #531,
 * mockup docs/mockups/components/clasificacionEntrenador.png; detalle
 * detalleClasificacion.png). Entrega aislada, igual que
 * `AsistenciaEquipoEntrenador`: la monta la issue #525, que guarda el
 * filtro de equipo compartido.
 *
 * Misma tabla que la tarjeta de Deportista (`TablaClasificacionCompacta`,
 * con PG/PP) y mismo detalle (`DetalleClasificacionModal`, con sus pestañas
 * Clasificación/Resultados, decisión explícita del usuario), más el
 * selector de equipo, que es el filtro compartido: cambiarlo aquí o en el
 * detalle mueve también Mis equipos y Asistencia.
 *
 * Una clasificación es siempre de un equipo, así que con "Todos los
 * equipos" (`null`) se muestra la del primer equipo por orden alfabético
 * (decisión explícita del usuario, como en el mockup, que enseña "Todos los
 * equipos" con la tabla cargada). Un equipo en varias competiciones
 * muestra la primera; elegir entre ellas es cosa del detalle, igual que en
 * Deportista. Ver docs/DESIGN.md §"ClasificacionEntrenador".
 */
export default function ClasificacionEntrenador({
  clasificaciones,
  resultados,
  equipos,
  equipoSeleccionadoId,
  onSeleccionar,
}: ClasificacionEntrenadorProps) {
  const [detalleAbierto, setDetalleAbierto] = useState(false)

  const equipoId = equipoSeleccionadoId ?? equipos[0]?.id ?? null
  const delEquipo = clasificaciones.filter((c) => c.equipoId === equipoId)
  const resultadosDelEquipo = resultados.filter((r) => r.equipoId === equipoId)
  const principal = delEquipo[0] ?? null

  const selector = (id: string) =>
    equipos.length > 1 && (
      <SelectorEquipoEntrenador id={id} equipos={equipos} equipoSeleccionadoId={equipoSeleccionadoId} onSeleccionar={onSeleccionar} />
    )

  return (
    // min-w-0: mismo motivo que en AsistenciaEquipoEntrenador (elemento de un grid en el dashboard, #525).
    <div className="min-w-0 rounded-lg border border-line bg-surface p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div className="flex items-center gap-3">
          <Trophy size={28} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
          <h3 className="font-body text-base font-bold text-ink">Clasificación</h3>
        </div>
        {selector('clasificacion-equipo-filtro')}
      </div>

      {equipos.length === 0 ? (
        <EmptyState
          compacta
          icono={<Trophy size={32} strokeWidth={1.75} className="text-club" />}
          titulo="Sin equipos asignados"
          descripcion="Todavía no eres entrenador/a principal ni secundario/a de ningún equipo."
        />
      ) : principal ? (
        <>
          <div className="rounded-lg border border-line px-2 py-1">
            <TablaClasificacionCompacta
              filas={filasDestacadas(principal.filas, principal.equipoId, FILAS_VISIBLES)}
              equipoPropioId={principal.equipoId}
            />
          </div>
          <button
            type="button"
            onClick={() => setDetalleAbierto(true)}
            className="mt-3 flex min-h-11 items-center gap-2 font-body text-sm font-medium text-club"
          >
            Ver clasificación completa
            <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </>
      ) : (
        <EmptyState
          compacta
          icono={<Trophy size={32} strokeWidth={1.75} className="text-club" />}
          titulo="Clasificación no disponible"
          descripcion="Esta sección solo está disponible cuando hay conectividad con el organizador de la competición."
        />
      )}

      {/* Sin exigir `principal`: desde el detalle se puede cambiar a un equipo sin clasificación, y el modal muestra su propio vacío. */}
      {detalleAbierto && (
        <DetalleClasificacionModal
          clasificaciones={delEquipo}
          resultados={resultadosDelEquipo}
          competicionInicialId={principal?.competicionId ?? ''}
          selectorEquipo={selector('clasificacion-equipo-filtro-detalle')}
          onCerrar={() => setDetalleAbierto(false)}
        />
      )}
    </div>
  )
}
