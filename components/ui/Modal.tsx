'use client'

import { ReactNode, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { ATRIBUTO_CIERRE_MODAL, useFocoModal } from '@/components/ui/useFocoModal'

/**
 * Techdebt #905: el diálogo siempre tiene nombre accesible — `titulo` o, si
 * se pinta una `cabecera` propia sin título, `etiqueta`.
 */
type NombreModal = { titulo: string; etiqueta?: string } | { titulo?: undefined; etiqueta: string }

type ModalProps = NombreModal & {
  onCerrar: () => void
  children: ReactNode
  /** Issue #477: `"sm"` (por defecto, `max-w-sm`, comportamiento de siempre) o `"md"` (`max-w-md`) para contenido que necesita más ancho, como una tabla. Issue #518: `"lg"` (`max-w-lg`) para una tabla con más columnas todavía. Feature #742: `"xl"` (`max-w-3xl`) para la clasificación expandida. Feature #814: `"2xl"` (`max-w-5xl`) para una rejilla de tres columnas (patrocinadores de la cabecera). */
  ancho?: 'sm' | 'md' | 'lg' | 'xl' | '2xl'
  /**
   * Feature #741 (filtros de Partidos en móvil, mockup
   * `docs/mockups/matches/FiltroPartidos_Expanded_Mobile.png`): `"centro"`
   * (por defecto, como siempre) o `"superior"` — panel anclado arriba, bajo
   * la cabecera verde de la app (`AppHeader`, 72 px), a todo el ancho, con
   * asa y sin oscurecer el fondo; ignora `ancho`.
   */
  posicion?: 'centro' | 'superior' | 'lateral'
  /** Feature #741: sustituye al rótulo de `titulo` (que sigue dando el nombre accesible del diálogo). */
  cabecera?: ReactNode
  /**
   * Feature #741: botón `X` "Cerrar" en la esquina superior derecha del
   * panel, para paneles altos (detalle de un partido) en los que en móvil
   * apenas queda fondo que pulsar para salir. Quien lo usa deja hueco a la
   * derecha de su primera fila (`pr-8`).
   */
  conCerrar?: boolean
  /**
   * Feature #843 (Pabellones y canchas, mockup
   * `docs/mockups/venues/gestionPabellones_Desktop.png`): con
   * `posicion="lateral"` — panel fijo a la derecha, bajo la cabecera verde,
   * de alto completo (a todo el ancho en móvil) y SIN fondo oscurecido: el
   * listado de detrás sigue visible y usable, así que no cierra al pulsar
   * fuera (sí con Escape o la `X` que ponga quien lo use en su `cabecera`).
   * `cabecera` queda fija arriba, `children` hace scroll y `pie` (acciones)
   * queda fijo abajo. Ignora `ancho` y `conCerrar`.
   *
   * Feature #267: en `"centro"`, `pie` queda fijo abajo del panel mientras el
   * contenido hace scroll vertical (Editar pabellón ya no es un panel lateral).
   */
  pie?: ReactNode
}

/**
 * Feature #742: modales abiertos, del de más abajo al de más arriba. Escape
 * cierra solo el de arriba (p. ej. la leyenda de la clasificación abierta
 * desde «Ver completa»), no todos los que escuchan la tecla a la vez.
 */
const pilaModales: symbol[] = []

function suscripcionVacia() {
  return () => {}
}

const ANCHO_CLASE: Record<NonNullable<ModalProps['ancho']>, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-3xl',
  '2xl': 'max-w-5xl',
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
export default function Modal({ titulo, etiqueta, onCerrar, children, ancho = 'sm', posicion = 'centro', cabecera, conCerrar = false, pie }: ModalProps) {
  // Techdebt #760: useLayoutEffect, no useEffect — se ejecuta en el mismo
  // commit que inserta el diálogo, así que no hay ningún momento en que se
  // vea el diálogo sin que Escape lo cierre. Con useEffect, si se abría por
  // una actualización fuera de un evento (p. ej. tras un fetch), un Escape
  // inmediato se perdía.
  //
  // Se registra una sola vez (con la última `onCerrar` en una ref): volver a
  // registrarse al cambiar `onCerrar` lo subiría a lo alto de la pila.
  const onCerrarRef = useRef(onCerrar)
  useLayoutEffect(() => {
    onCerrarRef.current = onCerrar
  })
  const [yo] = useState(() => Symbol('modal'))
  useLayoutEffect(() => {
    pilaModales.push(yo)
    function alPulsarTecla(evento: KeyboardEvent) {
      if (evento.key === 'Escape' && pilaModales[pilaModales.length - 1] === yo) onCerrarRef.current()
    }
    document.addEventListener('keydown', alPulsarTecla)
    return () => {
      document.removeEventListener('keydown', alPulsarTecla)
      pilaModales.splice(pilaModales.indexOf(yo), 1)
    }
  }, [yo])

  // Solo en el cliente: en el servidor no hay `document`, y montar el portal
  // ya en la hidratación no coincidiría con el HTML del servidor.
  const enCliente = useSyncExternalStore(suscripcionVacia, () => true, () => false)
  const panel = useRef<HTMLDivElement>(null)
  const superior = posicion === 'superior'
  const nombre = titulo ?? etiqueta
  useFocoModal(panel, { activo: enCliente, modal: posicion !== 'lateral', esElDeArriba: () => pilaModales[pilaModales.length - 1] === yo })
  if (!enCliente) return null

  if (posicion === 'lateral') {
    return createPortal(
      <div
        ref={panel}
        role="dialog"
        aria-label={nombre}
        tabIndex={-1}
        className="fixed bottom-0 right-0 top-[72px] z-40 flex w-full flex-col border-l border-line bg-surface focus:outline-none md:max-w-[396px]"
      >
        {cabecera ??
          (titulo && (
            <h2 className="border-b border-line px-4 py-3 font-display text-sm font-bold uppercase tracking-wide text-ink">{titulo}</h2>
          ))}
        <div className="flex-1 overflow-y-auto p-4">{children}</div>
        {pie && <div className="border-t border-line bg-surface p-4">{pie}</div>}
      </div>,
      document.body,
    )
  }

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
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={nombre}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        // Feature #630: con contenido más alto que la pantalla (p. ej. la
        // convocatoria con deportistas de otros equipos) el panel se recortaba
        // por arriba y por abajo sin forma de llegar al resto — ahora hace
        // scroll dentro del hueco que deja el `p-4` del fondo.
        className={`max-h-full w-full overflow-y-auto focus:outline-none ${superior ? '' : ANCHO_CLASE[ancho]} rounded-lg border border-line bg-surface p-4 shadow-md ${conCerrar ? 'relative' : ''}`}
      >
        {conCerrar && (
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar"
            {...{ [ATRIBUTO_CIERRE_MODAL]: '' }}
            className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-lg text-ink hover:bg-marfil"
          >
            <X size={20} strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
        {superior && <div className="mx-auto mb-3 h-1 w-12 rounded-full bg-line" aria-hidden="true" />}
        {cabecera ?? (titulo && (
          <h2 className={`mb-3 font-display text-sm font-bold uppercase tracking-wide text-ink ${conCerrar ? 'pr-8' : ''}`}>{titulo}</h2>
        ))}
        {children}
        {pie && <div className="sticky -bottom-4 -mx-4 -mb-4 mt-4 border-t border-line bg-surface p-4">{pie}</div>}
      </div>
    </div>,
    document.body,
  )
}
