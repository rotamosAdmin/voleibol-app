'use client'

import type { DecisionCambioEntrenador } from '@/lib/sincronizarEntrenadorHorario'

/**
 * Aviso de "sesión de hoy ya reasignada" al cambiar el entrenador habitual
 * de un horario planificado (issue #79, caso B). Reemplaza la primera
 * versión (dos `confirm()` encadenados) por un modal de tres opciones
 * claras — pedido explícito del usuario tras probarlo: encadenar avisos
 * era demasiado trabajo y texto para decidir algo tan simple.
 */
export default function ModalConflictoEntrenadorHabitual({
  nombreActual,
  onDecision,
}: {
  nombreActual: string
  onDecision: (decision: DecisionCambioEntrenador) => void
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-sm rounded-lg bg-white p-5 shadow-xl">
        <h3 className="text-base font-semibold text-gray-900">Cambio de entrenador habitual</h3>
        <p className="mt-2 text-sm text-gray-600">
          La sesión de <strong>hoy</strong> de este horario ya está a cargo de{' '}
          <strong>{nombreActual}</strong> (reasignación manual). ¿Qué quieres hacer?
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <button
            onClick={() => onDecision({ aplicar: true, deshacerReasignacion: true })}
            className="w-full rounded-md bg-[var(--verde-oscuro)] px-3 py-2.5 text-sm font-medium text-white hover:bg-[var(--verde)] transition-colors"
          >
            Cambiar también esta sesión
          </button>
          <button
            onClick={() => onDecision({ aplicar: true, deshacerReasignacion: false })}
            className="w-full rounded-md border border-gray-300 px-3 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Solo futuros entrenamientos
          </button>
          <button
            onClick={() => onDecision({ aplicar: false })}
            className="w-full px-3 py-2 text-sm text-gray-500 hover:text-gray-700"
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>
  )
}
