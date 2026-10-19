'use client'

import { TriangleAlert } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { AVISO_PUNTOS_IRREGULARES } from '@/lib/ligas/resultadoPartidoLiga'

/**
 * Aviso previo a anotar puntos irregulares (feature #876): los que incumplen
 * las reglas de la edición (set a 25 con diferencia de 2, o a 15 en el
 * decisivo). El árbitro no puede introducirlos sin aceptar el aviso a
 * conciencia: «Cancelar» deja el marcador como estaba y «Continuar» los anota
 * y quedan marcados como irregulares en el acta. `motivo` dice qué regla se
 * incumple.
 */
export default function AvisoPuntosIrregulares({ motivo, onContinuar, onCancelar }: { motivo: string; onContinuar: () => void; onCancelar: () => void }) {
  return (
    <Modal titulo="Puntos irregulares" onCerrar={onCancelar}>
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <TriangleAlert size={24} strokeWidth={1.75} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
          <div className="flex flex-col gap-2 font-body text-sm text-ink">
            <p>{AVISO_PUNTOS_IRREGULARES}</p>
            <p className="text-text-secondary">{motivo}</p>
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <PrimaryButton type="button" tono="peligro" onClick={onContinuar}>
            Continuar y anotarlos
          </PrimaryButton>
          <SecondaryButton type="button" onClick={onCancelar}>
            Cancelar
          </SecondaryButton>
        </div>
      </div>
    </Modal>
  )
}
