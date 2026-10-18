'use client'

import { useState } from 'react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { rolEntrenadorEquipo } from '@/lib/rolEntrenador'
import type { PropuestaEntrenadorFusion } from '@/lib/decisionFusionHorarios'

type Entrenador = { id: string; nombre: string }

/**
 * Issue #261: al fusionar dos horarios (issue #259), si cada uno tiene un
 * entrenador habitual distinto hay que decidir cuál se queda como
 * responsable único del entrenamiento fusionado (balones incluidos) — los
 * dos horarios pasan a compartir el mismo `entrenador_habitual_id` desde
 * este momento (`lib/db/fusionHorarios.ts#sincronizarEntrenadorFusion`).
 * Los dos candidatos se etiquetan con `rolEntrenadorEquipo()` (mismo
 * criterio que ya usan los cuadrantes) y se ofrece un tercero cualquiera
 * para el caso de que quien lo vaya a llevar de verdad no sea ninguno de
 * los dos habituales.
 */
export default function ModalEntrenadorFusion({
  propuesta,
  equipo,
  entrenadores,
  onDecision,
}: {
  propuesta: PropuestaEntrenadorFusion
  equipo: { entrenador_principal_id: string | null; entrenador_secundario_id: string | null }
  entrenadores: Entrenador[]
  onDecision: (entrenadorId: string | null) => void
}) {
  const [otroElegido, setOtroElegido] = useState('')
  const [mostrarOtro, setMostrarOtro] = useState(false)

  const nombreDe = (id: string) => entrenadores.find((en) => en.id === id)?.nombre ?? '—'
  const rolDe = (id: string) => rolEntrenadorEquipo(id, equipo)

  return (
    <Modal titulo="¿Quién lleva el entrenamiento fusionado?" onCerrar={() => onDecision(null)} conCerrar>
      <p className="text-sm font-body text-text-secondary">
        Los dos horarios que se van a fusionar tienen un entrenador distinto. El total de balones de las dos
        pistas pasa a ser responsabilidad de una única persona — elige quién.
      </p>
      <div className="mt-4 flex flex-col gap-2">
        <PrimaryButton type="button" tono="club" onClick={() => onDecision(propuesta.entrenadorActualId)} className="w-full">
          {rolDe(propuesta.entrenadorActualId)}: {nombreDe(propuesta.entrenadorActualId)}
        </PrimaryButton>
        <PrimaryButton type="button" tono="club" onClick={() => onDecision(propuesta.entrenadorParejaId)} className="w-full">
          {rolDe(propuesta.entrenadorParejaId)}: {nombreDe(propuesta.entrenadorParejaId)}
        </PrimaryButton>

        {!mostrarOtro && (
          <SecondaryButton type="button" onClick={() => setMostrarOtro(true)} className="w-full">
            Otro entrenador
          </SecondaryButton>
        )}

        {mostrarOtro && (
          <div className="flex flex-col gap-2">
            <select
              value={otroElegido}
              onChange={(e) => setOtroElegido(e.target.value)}
              className="h-10 w-full rounded-lg border border-line bg-surface px-3 font-body text-sm text-ink"
            >
              <option value="">Selecciona…</option>
              {entrenadores.map((en) => (
                <option key={en.id} value={en.id}>{en.nombre}</option>
              ))}
            </select>
            <PrimaryButton type="button" disabled={!otroElegido} onClick={() => onDecision(otroElegido)} className="w-full">
              Confirmar
            </PrimaryButton>
          </div>
        )}

        <button
          type="button"
          onClick={() => onDecision(null)}
          className="w-full px-3 py-2 text-sm font-body text-text-secondary hover:text-ink"
        >
          Cancelar la fusión
        </button>
      </div>
    </Modal>
  )
}
