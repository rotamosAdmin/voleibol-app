'use client'

import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { nombreDia } from '@/lib/diasSemana'
import type { DecisionFusionHorarios, PropuestaFusionHorarios } from '@/lib/decisionFusionHorarios'

/**
 * Pregunta de fusión de canchas (issue #259): el equipo ya tiene otro
 * horario planificado a la vez en otra cancha del mismo pabellón. Fusionar
 * NO une las canchas como recurso físico — siguen siendo dos pistas
 * independientes, solo se presentan como un único entrenamiento — así que el
 * texto evita hablar de "fusionar canchas" y habla del entrenamiento.
 */
export default function ModalFusionCanchas({
  propuesta,
  onDecision,
}: {
  propuesta: PropuestaFusionHorarios
  onDecision: (decision: DecisionFusionHorarios) => void
}) {
  return (
    <Modal titulo="Coincide con otro horario del equipo" onCerrar={() => onDecision({ decision: 'cancelar' })} conCerrar>
      <p className="text-sm font-body text-text-secondary">
        Este equipo ya tiene otro horario planificado el {nombreDia(propuesta.diaSemana)} a las{' '}
        {propuesta.horaInicio.slice(0, 5)}, en otra cancha del mismo pabellón. ¿Es el mismo entrenamiento
        repartido en dos pistas, o dos entrenamientos independientes que coinciden por casualidad?
      </p>
      <div className="mt-4 flex flex-col gap-2">
        {/* type="button" explícito: este modal se renderiza dentro de un
            <form> en las pantallas de creación, y un <button> sin type
            dentro de un form es un submit implícito — sin esto, elegir aquí
            volvería a disparar el envío del formulario. */}
        <PrimaryButton
          type="button"
          tono="club"
          onClick={() => onDecision({ decision: 'fusionar', horarioParejaId: propuesta.horarioParejaId })}
          className="w-full"
        >
          Es un único entrenamiento en dos pistas
        </PrimaryButton>
        <SecondaryButton
          type="button"
          onClick={() => onDecision({ decision: 'independiente' })}
          className="w-full"
        >
          Son entrenamientos independientes
        </SecondaryButton>
        <button
          type="button"
          onClick={() => onDecision({ decision: 'cancelar' })}
          className="w-full px-3 py-2 text-sm font-body text-text-secondary hover:text-ink"
        >
          Cancelar
        </button>
      </div>
    </Modal>
  )
}
