'use client'

import { ReactNode, useLayoutEffect, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

type ModalProps = {
  titulo?: string
  onCerrar: () => void
  children: ReactNode
  /** Issue #477: `"sm"` (por defecto, `max-w-sm`, comportamiento de siempre) o `"md"` (`max-w-md`) para contenido que necesita más ancho, como una tabla. Issue #518: `"lg"` (`max-w-lg`) para una tabla con más columnas todavía. */
  ancho?: 'sm' | 'md' | 'lg'
  /**
   * Feature #741 (filtros de Partidos en móvil, mockup
   * `public/Mocks/matches/FiltroPartidos_Expanded_Mobile.png`): `"centro"`
   * (por defecto, como siempre) o `"superior"` — panel anclado arriba, bajo
   * la cabecera verde de la app (`AppHeader`, 72 px), a todo el ancho, con
   * asa y sin oscurecer el fondo; ignora `ancho`.
   */
  posicion?: 'centro' | 'superior'
  /** Feature #741: sustituye al rótulo de `titulo` (que sigue dando el nombre accesible del diálogo). */
  cabecera?: ReactNode
  /**
   * Feature #741: botón `X` "Cerrar" en la esquina superior derecha del
   * panel, para paneles altos (detalle de un partido) en los que en móvil
   * apenas queda fondo que pulsar para salir. Quien lo usa deja hueco a la
   * derecha de su primera fila (`pr-8`).
   */
  conCerrar?: boolean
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
export default function Modal({ titulo, onCerrar, children, ancho = 'sm', posicion = 'centro', cabecera, conCerrar = false }: ModalProps) {
  // Techdebt #760: useLayoutEffect, no useEffect — se ejecuta en el mismo
  // commit que inserta el diálogo, así que no hay ningún momento en que se
  // vea el diálogo sin que Escape lo cierre. Con useEffect, si se abría por
  // una actualización fuera de un evento (p. ej. tras un fetch), un Escape
  // inmediato se perdía.
  useLayoutEffect(() => {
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

  const superior = posicion === 'superior'

  return createPortal(
    <div
      className={
        superior
          ? 'fixed inset-0 z-50 flex items-start justify-center px-0.5 pb-4 pt-[72px]'
          : 'fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4'
      }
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
        className={`max-h-full w-full overflow-y-auto ${superior ? '' : ANCHO_CLASE[ancho]} rounded-lg border border-line bg-surface p-4 shadow-md ${conCerrar ? 'relative' : ''}`}
      >
        {conCerrar && (
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar"
            className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-lg text-ink hover:bg-marfil"
          >
            <X size={20} strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
        {superior && <div className="mx-auto mb-3 h-1 w-12 rounded-full bg-line" aria-hidden="true" />}
        {cabecera ?? (titulo && (
          <h2 className="mb-3 font-display text-sm font-bold uppercase tracking-wide text-ink">{titulo}</h2>
        ))}
        {children}
      </div>
    </div>,
    document.body,
  )
}
