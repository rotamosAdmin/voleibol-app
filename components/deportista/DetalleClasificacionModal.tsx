'use client'

import { useState, type ReactNode } from 'react'
import { BarChart3 } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import Modal from '@/components/ui/Modal'
import SegmentTabs from '@/components/ui/SegmentTabs'
import type { ClasificacionDeEquipo } from '@/lib/competiciones/obtenerClasificaciones'
import type { ResultadosDeEquipo } from '@/lib/competiciones/obtenerResultados'
import { TablaClasificacionCompacta } from './ClasificacionCard'
import { ListaResultadosCompacta } from './ListaResultados'

type DetalleClasificacionModalProps = {
  clasificaciones: ClasificacionDeEquipo[]
  resultados: ResultadosDeEquipo[]
  competicionInicialId: string
  onCerrar: () => void
  /**
   * Issue #531: selector de equipo del dashboard de Entrenador
   * (`SelectorEquipoEntrenador`), encima del de competición. Al cambiar de
   * equipo, `clasificaciones` pasa a ser la del nuevo equipo — puede llegar
   * vacía (equipo sin clasificación sincronizada). Deportista no lo usa.
   */
  selectorEquipo?: ReactNode
}

const PESTANAS = [
  { id: 'clasificacion', etiqueta: 'Clasificación' },
  { id: 'resultados', etiqueta: 'Resultados' },
]

/**
 * Modal de detalle de "Clasificación" — componente contractual, ver mockup
 * `docs/mockups/components/detalleClasificacion.png` (issue #442, épica #430).
 * Reutiliza `Modal` (issue #203) sin su `titulo` estándar, mismo criterio
 * que `DetalleMiEquipoModal`.
 *
 * El mockup tiene dos pestañas ("Clasificación"/"Resultados"); la #442 solo
 * pedía la clasificación en sí (decisión explícita del usuario, "Resultados"
 * quedó como sub-issue aparte). Esta es esa sub-issue (#467): añade
 * `SegmentTabs` (`variante="subrayado"`, sin iconos — el mockup no los
 * tiene aquí, a diferencia de `DetalleMiEquipoModal`) para alternar entre
 * ambas. El contenido de "Resultados" no está en ningún mockup (la #442 lo
 * dejó fuera antes de llegar a especificarlo) — se construye con el mismo
 * criterio que `TablaClasificacionCompacta`: lista a mano, sin componente
 * nuevo en `components/ui/`.
 *
 * El desplegable "Cadete · Grupo A" del mockup solo tiene sentido con más
 * de una clasificación disponible (varios equipos del deportista, o un
 * equipo en varias competiciones a la vez — nota "Preparado para múltiples
 * competiciones" de la propia issue, decisión explícita del usuario): con
 * una sola, se muestra como texto plano, igual que en `ClasificacionCard`.
 * `<select>` nativo con el mismo estilo que `FilterBar` — sin componente de
 * desplegable propio en `components/ui/` que cubra este caso. Aplica a
 * ambas pestañas por igual (misma competición seleccionada en las dos).
 */
export default function DetalleClasificacionModal({
  clasificaciones,
  resultados,
  competicionInicialId,
  onCerrar,
  selectorEquipo,
}: DetalleClasificacionModalProps) {
  const [competicionId, setCompeticionId] = useState(competicionInicialId)
  const [pestanaActiva, setPestanaActiva] = useState('clasificacion')
  // Con `selectorEquipo`, `clasificaciones` cambia al cambiar de equipo: si la competición elegida ya no está, vale la primera.
  const seleccionada = clasificaciones.find((c) => c.competicionId === competicionId) ?? clasificaciones[0]

  if (!seleccionada) {
    return (
      <Modal onCerrar={onCerrar} ancho="lg" conCerrar>
        {selectorEquipo ? <div className="mb-4 flex flex-col pr-8">{selectorEquipo}</div> : <div className="h-8" aria-hidden="true" />}
        <EmptyState
          compacta
          icono={<BarChart3 size={32} className="text-club" aria-hidden="true" />}
          titulo="Clasificación no disponible"
          descripcion="Esta sección solo está disponible cuando hay conectividad con el organizador de la competición."
        />
      </Modal>
    )
  }

  const resultadosSeleccionados = resultados.find((r) => r.competicionId === seleccionada.competicionId)

  return (
    // Feature #742: `xl` para la clasificación expandida (en móvil, scroll
    // horizontal de los números) y `X` de cerrar en la esquina, como los
    // detalles de partido: en móvil el panel ocupa casi toda la pantalla.
    // `pr-8` deja hueco a la `X` en las dos primeras filas.
    <Modal onCerrar={onCerrar} ancho="xl" conCerrar>
      <div className="pr-8">
        {selectorEquipo && <div className="mb-4 flex flex-col">{selectorEquipo}</div>}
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
          <p className="flex min-h-11 items-center font-body text-sm font-medium text-ink">{seleccionada.competicionEtiqueta}</p>
        )}
      </div>

      <div className="mt-4">
        <SegmentTabs opciones={PESTANAS} activa={pestanaActiva} onCambiar={setPestanaActiva} variante="subrayado" />
      </div>

      <div className="mt-4 max-h-96 overflow-y-auto">
        {pestanaActiva === 'clasificacion' ? (
          <TablaClasificacionCompacta filas={seleccionada.filas} equipoPropioId={seleccionada.equipoId} expandida />
        ) : (
          <ListaResultadosCompacta partidos={resultadosSeleccionados?.partidos ?? []} />
        )}
      </div>
    </Modal>
  )
}
