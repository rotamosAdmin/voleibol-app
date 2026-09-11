'use client'

import { Minus, Plus } from 'lucide-react'

type CounterFieldProps = {
  titulo: string
  valor: number
  onDecrementar: () => void
  onIncrementar: () => void
  disabled?: boolean
  etiquetaDecrementar: string
  etiquetaIncrementar: string
}

/**
 * Contador de balones — ver docs/DESIGN.md §20.6. Los cambios quedan
 * únicamente en memoria (estado de quien lo use): nunca guarda
 * automáticamente, la persistencia ocurre al finalizar el entrenamiento.
 */
export default function CounterField({
  titulo,
  valor,
  onDecrementar,
  onIncrementar,
  disabled,
  etiquetaDecrementar,
  etiquetaIncrementar,
}: CounterFieldProps) {
  return (
    <div className="rounded-lg border border-line bg-marfil p-4">
      <p className="mb-3 font-body text-xs font-semibold uppercase tracking-wide text-text-secondary">{titulo}</p>
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onDecrementar}
          disabled={disabled}
          aria-label={etiquetaDecrementar}
          className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-club text-club transition-colors hover:bg-club/10 disabled:border-line disabled:text-text-secondary disabled:opacity-30 disabled:hover:bg-transparent"
        >
          <Minus size={18} aria-hidden="true" />
        </button>
        <span className="font-display text-3xl font-bold text-ink">{valor}</span>
        <button
          type="button"
          onClick={onIncrementar}
          disabled={disabled}
          aria-label={etiquetaIncrementar}
          className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-club text-club transition-colors hover:bg-club/10 disabled:border-line disabled:text-text-secondary disabled:opacity-30 disabled:hover:bg-transparent"
        >
          <Plus size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
