import { ChevronLeft, ChevronRight } from 'lucide-react'

type WeekSelectorProps = {
  rangoTexto: string
  onAnterior: () => void
  onSiguiente: () => void
  onHoy: () => void
}

/**
 * Flechas + botón "Hoy" + rango de fechas — ver docs/DESIGN.md.
 */
export default function WeekSelector({ rangoTexto, onAnterior, onSiguiente, onHoy }: WeekSelectorProps) {
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={onAnterior}
        aria-label="Semana anterior"
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink hover:bg-marfil"
      >
        <ChevronLeft size={18} />
      </button>
      <span className="min-w-[11rem] text-center text-sm font-medium font-body text-ink">{rangoTexto}</span>
      <button
        type="button"
        onClick={onSiguiente}
        aria-label="Semana siguiente"
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink hover:bg-marfil"
      >
        <ChevronRight size={18} />
      </button>
      <button
        type="button"
        onClick={onHoy}
        className="h-9 rounded-lg border border-line px-3 text-sm font-medium font-body text-ink hover:bg-marfil"
      >
        Hoy
      </button>
    </div>
  )
}
