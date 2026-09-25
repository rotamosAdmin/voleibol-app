'use client'

import { useState } from 'react'
import Modal from '@/components/ui/Modal'
import type { ClasificacionDeEquipo } from '@/lib/competiciones/obtenerClasificaciones'
import { TablaClasificacionCompacta } from './ClasificacionCard'

type DetalleClasificacionModalProps = {
  clasificaciones: ClasificacionDeEquipo[]
  competicionInicialId: string
  onCerrar: () => void
}

/**
 * Modal de detalle de "Clasificación" — componente contractual, ver mockup
 * `public/components/detalleClasificacion.png` (issue #442, épica #430).
 * Reutiliza `Modal` (issue #203) sin su `titulo` estándar, mismo criterio
 * que `DetalleMiEquipoModal`.
 *
 * El mockup tiene dos pestañas ("Clasificación"/"Resultados"); los
 * criterios de aceptación de la #442 solo piden la clasificación en sí
 * (posición/equipo/puntos/PJ/resaltado/enlace) — "Resultados" queda fuera
 * de esta issue (decisión explícita del usuario) y se deja como sub-issue
 * aparte, así que aquí no se monta ningún `SegmentTabs`.
 *
 * El desplegable "Cadete · Grupo A" del mockup solo tiene sentido con más
 * de una clasificación disponible (varios equipos del deportista, o un
 * equipo en varias competiciones a la vez — nota "Preparado para múltiples
 * competiciones" de la propia issue, decisión explícita del usuario): con
 * una sola, se muestra como texto plano, igual que en `ClasificacionCard`.
 * `<select>` nativo con el mismo estilo que `FilterBar` — sin componente de
 * desplegable propio en `components/ui/` que cubra este caso.
 */
export default function DetalleClasificacionModal({ clasificaciones, competicionInicialId, onCerrar }: DetalleClasificacionModalProps) {
  const [competicionId, setCompeticionId] = useState(competicionInicialId)
  const seleccionada = clasificaciones.find((c) => c.competicionId === competicionId) ?? clasificaciones[0]

  return (
    <Modal onCerrar={onCerrar}>
      {clasificaciones.length > 1 ? (
        <select
          value={seleccionada.competicionId}
          onChange={(e) => setCompeticionId(e.target.value)}
          className="h-11 w-full rounded-lg border border-line bg-surface px-3 font-body text-sm font-medium text-ink focus:border-club focus:outline-none"
        >
          {clasificaciones.map((c) => (
            <option key={c.competicionId} value={c.competicionId}>
              {c.competicionEtiqueta}
            </option>
          ))}
        </select>
      ) : (
        <p className="font-body text-sm font-medium text-ink">{seleccionada.competicionEtiqueta}</p>
      )}

      <div className="mt-4 max-h-96 overflow-y-auto">
        <TablaClasificacionCompacta filas={seleccionada.filas} equipoPropioId={seleccionada.equipoId} />
      </div>
    </Modal>
  )
}
