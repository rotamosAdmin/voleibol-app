'use client'

import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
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
    <Modal titulo="Cambio de entrenador habitual" onCerrar={() => onDecision({ aplicar: false })} conCerrar>
      <p className="text-sm font-body text-text-secondary">
        La sesión de <strong>hoy</strong> de este horario ya está a cargo de{' '}
        <strong>{nombreActual}</strong> (reasignación manual). ¿Qué quieres hacer?
      </p>
      <div className="mt-4 flex flex-col gap-2">
        <PrimaryButton
          type="button"
          tono="club"
          onClick={() => onDecision({ aplicar: true, deshacerReasignacion: true })}
          className="w-full"
        >
          Cambiar también esta sesión
        </PrimaryButton>
        <SecondaryButton
          type="button"
          onClick={() => onDecision({ aplicar: true, deshacerReasignacion: false })}
          className="w-full"
        >
          Solo futuros entrenamientos
        </SecondaryButton>
        <button
          type="button"
          onClick={() => onDecision({ aplicar: false })}
          className="w-full px-3 py-2 text-sm font-body text-text-secondary hover:text-ink"
        >
          Cancelar
        </button>
      </div>
    </Modal>
  )
}
