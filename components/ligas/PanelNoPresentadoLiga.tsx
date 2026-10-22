import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'

type Props = {
  local: string
  visitante: string
  /** Puntos de un set ganado, para el texto «0-2 al ausente». */
  puntosSet: number
  ausente: 'local' | 'visitante'
  decision: 'anular' | 'derrota'
  ocupado: boolean
  onAusente: (lado: 'local' | 'visitante') => void
  onDecision: (decision: 'anular' | 'derrota') => void
  onCancelar: () => void
  onConfirmar: () => void
}

/** Solo el organizador (`puedeAnular`): quién no se presentó y si se anula el partido o se le da 0-2 al ausente. */
export default function PanelNoPresentadoLiga({ local, visitante, puntosSet, ausente, decision, ocupado, onAusente, onDecision, onCancelar, onConfirmar }: Props) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line p-3">
      <p className="font-body text-sm font-medium text-ink">¿Quién no se presentó?</p>
      <div className="flex flex-col gap-1">
        {(['local', 'visitante'] as const).map((lado) => (
          <label key={lado} className="flex items-center gap-2 font-body text-sm text-ink">
            <input type="radio" name="ausente" checked={ausente === lado} onChange={() => onAusente(lado)} />
            {lado === 'local' ? local : visitante}
          </label>
        ))}
      </div>
      <p className="font-body text-sm font-medium text-ink">¿Qué se hace con el partido?</p>
      <div className="flex flex-col gap-1">
        <label className="flex items-center gap-2 font-body text-sm text-ink">
          <input type="radio" name="decision" checked={decision === 'anular'} onChange={() => onDecision('anular')} />
          Anular el partido (no puntúa y el cruce queda libre)
        </label>
        <label className="flex items-center gap-2 font-body text-sm text-ink">
          <input type="radio" name="decision" checked={decision === 'derrota'} onChange={() => onDecision('derrota')} />
          Dar el partido 0-2 al ausente ({puntosSet}-0, {puntosSet}-0)
        </label>
      </div>
      <div className="flex justify-end gap-2">
        <SecondaryButton type="button" onClick={onCancelar} disabled={ocupado}>
          Cancelar
        </SecondaryButton>
        <PrimaryButton type="button" tono="peligro" disabled={ocupado} onClick={onConfirmar}>
          Confirmar
        </PrimaryButton>
      </div>
    </div>
  )
}
