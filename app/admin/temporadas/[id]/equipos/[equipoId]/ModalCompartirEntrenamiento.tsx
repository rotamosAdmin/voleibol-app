'use client'

import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import { nombreDia } from '@/lib/diasSemana'
import type { PropuestaComparticion } from '@/lib/decisionComparticionHorarios'

/**
 * Feature #827: el horario que se guarda coincide exactamente (cancha, día,
 * hora y duración) con el de otro equipo. Si entrenan juntos se guarda como
 * entrenamiento compartido; si no, no se puede guardar ahí (la cancha está
 * ocupada), así que la otra opción es cancelar. Mismo formato que
 * `ModalFusionCanchas` (issue #259).
 */
export default function ModalCompartirEntrenamiento({
  propuesta,
  onDecision,
}: {
  propuesta: PropuestaComparticion
  onDecision: (compartir: boolean) => void
}) {
  return (
    <Modal titulo="La cancha ya está ocupada" onCerrar={() => onDecision(false)} conCerrar>
      <p className="text-sm font-body text-text-secondary">
        {propuesta.equipoNombre} ya entrena el {nombreDia(propuesta.diaSemana)} a las{' '}
        {propuesta.horaInicio.slice(0, 5)} en esta misma cancha. ¿Entrenan juntos? Cada equipo mantendrá su
        propia sesión, entrenador y asistencia.
      </p>
      <div className="mt-4 flex flex-col gap-2">
        {/* type="button": este modal se pinta dentro de un <form> (ver ModalFusionCanchas). */}
        <PrimaryButton type="button" tono="club" onClick={() => onDecision(true)} className="w-full">
          Entrenan juntos
        </PrimaryButton>
        <button
          type="button"
          onClick={() => onDecision(false)}
          className="w-full px-3 py-2 text-sm font-body text-text-secondary hover:text-ink"
        >
          Cancelar
        </button>
      </div>
    </Modal>
  )
}
