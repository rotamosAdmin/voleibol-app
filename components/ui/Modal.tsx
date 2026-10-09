'use client'

import { ReactNode, useEffect, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

type ModalProps = {
  titulo?: string
  onCerrar: () => void
  children: ReactNode
  /** Issue #477: `"sm"` (por defecto, `max-w-sm`, comportamiento de siempre) o `"md"` (`max-w-md`) para contenido que necesita más ancho, como una tabla. Issue #518: `"lg"` (`max-w-lg`) para una tabla con más columnas todavía. */
  ancho?: 'sm' | 'md' | 'lg'
}

function suscripcionVacia() {
  return () => {}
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
 *
 * Bugfix #687: se monta en `document.body` con un portal, no donde se
 * renderiza. Abierto desde un contenedor con su propio stacking context
 * (p. ej. una `TrainingCard` cancelada, con `opacity-60`), su `z-50` solo
 * valía dentro de ese contenedor: lo tapaban las tarjetas pintadas después
 * y heredaba la opacidad. Los eventos de React siguen subiendo por el árbol
 * de componentes, de ahí los `stopPropagation`.
 */
export default function Modal({ titulo, onCerrar, children, ancho = 'sm' }: ModalProps) {
  useEffect(() => {
    function alPulsarTecla(evento: KeyboardEvent) {
      if (evento.key === 'Escape') onCerrar()
    }
    document.addEventListener('keydown', alPulsarTecla)
    return () => document.removeEventListener('keydown', alPulsarTecla)
  }, [onCerrar])

  // Solo en el cliente: en el servidor no hay `document`, y montar el portal
  // ya en la hidratación no coincidiría con el HTML del servidor.
  const enCliente = useSyncExternalStore(suscripcionVacia, () => true, () => false)
  if (!enCliente) return null

  return createPortal(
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
    </div>,
    document.body,
  )
}
