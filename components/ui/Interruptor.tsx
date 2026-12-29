type InterruptorProps = {
  activo: boolean
  onCambiar: (activo: boolean) => void
  /** Texto junto al interruptor (mockup: «Activo»); también su nombre accesible. */
  etiqueta: string
  /** Nombre accesible si `etiqueta` no basta (p. ej. una por fila: «Activo: GlobalSport»). */
  nombreAccesible?: string
  disabled?: boolean
}

/**
 * Interruptor on/off (feature #812, mockup
 * `docs/mockups/ads/Ajustes_Patrocinadores_Desktop.png`: «Activo» de cada
 * patrocinador). Pista verde institucional encendido, `line` apagado;
 * no trae "Guardar": cuándo se aplica lo decide quien lo usa. `role="switch"` con `aria-checked`.
 */
export default function Interruptor({ activo, onCambiar, etiqueta, nombreAccesible, disabled = false }: InterruptorProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={activo}
      aria-label={nombreAccesible}
      disabled={disabled}
      onClick={() => onCambiar(!activo)}
      className="inline-flex items-center gap-2 rounded-lg font-body text-sm text-ink disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span
        aria-hidden="true"
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
          activo ? 'border-club bg-club' : 'border-line bg-line'
        }`}
      >
        <span
          className={`h-4 w-4 rounded-full bg-surface transition-transform ${activo ? 'translate-x-4' : 'translate-x-0.5'}`}
        />
      </span>
      {etiqueta}
    </button>
  )
}
