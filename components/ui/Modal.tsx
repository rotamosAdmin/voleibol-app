'use client'

import { ReactNode, useEffect } from 'react'

type ModalProps = {
  titulo?: string
  onCerrar: () => void
  children: ReactNode
  /** Issue #477: `"sm"` (por defecto, `max-w-sm`, comportamiento de siempre) o `"md"` (`max-w-md`) para contenido que necesita más ancho, como una tabla. Issue #518: `"lg"` (`max-w-lg`) para una tabla con más columnas todavía. */
  ancho?: 'sm' | 'md' | 'lg'
}

const ANCHO_CLASE: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
}

/**
 * Diálogo modal centrado — ver docs/DESIGN.md §6: única superficie (con
 * popovers/menús flotantes) donde se permite sombra. Cierra con Escape o
 * al pulsar fuera del panel.
 */
export default function Modal({ titulo, onCerrar, children, ancho = 'sm' }: ModalProps) {
  useEffect(() => {
    function alPulsarTecla(evento: KeyboardEvent) {
      if (evento.key === 'Escape') onCerrar()
    }
    document.addEventListener('keydown', alPulsarTecla)
    return () => document.removeEventListener('keydown', alPulsarTecla)
  }, [onCerrar])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
      onClick={(e) => {
        e.stopPropagation()
        onCerrar()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        onClick={(e) => e.stopPropagation()}
        // Feature #630: con contenido más alto que la pantalla (p. ej. la
        // convocatoria con deportistas de otros equipos) el panel se recortaba
        // por arriba y por abajo sin forma de llegar al resto — ahora hace
        // scroll dentro del hueco que deja el `p-4` del fondo.
        className={`max-h-full w-full overflow-y-auto ${ANCHO_CLASE[ancho]} rounded-lg border border-line bg-surface p-4 shadow-md`}
      >
        {titulo && (
          <h2 className="mb-3 font-display text-sm font-bold uppercase tracking-wide text-ink">{titulo}</h2>
        )}
        {children}
      </div>
    </div>
  )
}
