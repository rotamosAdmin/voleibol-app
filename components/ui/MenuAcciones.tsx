'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MoreVertical } from 'lucide-react'

type MenuAccionesProps = {
  /** Etiqueta accesible del botón `⋮`. */
  etiqueta: string
  /** Botón de 32 px (dentro de una fila) en vez de los 44 px de una cabecera. */
  compacto?: boolean
  /** Anchura del menú desplegado (clase Tailwind). */
  ancho?: string
  deshabilitado?: boolean
  /** Las opciones; reciben `cerrar` para replegar el menú al elegir una. */
  children: (cerrar: () => void) => ReactNode
}

/**
 * Menú `⋮` (features #749 y #812, techdebt #908): botón con borde y menú
 * flotante a su derecha (con sombra, como los popovers de docs/DESIGN.md),
 * que se cierra al pulsar fuera o `Escape`. Las opciones son `OpcionMenu`.
 */
export default function MenuAcciones({ etiqueta, compacto = false, ancho = 'w-56', deshabilitado = false, children }: MenuAccionesProps) {
  const [abierto, setAbierto] = useState(false)
  const contenedor = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!abierto) return
    function alPulsarFuera(evento: MouseEvent) {
      if (!contenedor.current?.contains(evento.target as Node)) setAbierto(false)
    }
    function alPulsarTecla(evento: KeyboardEvent) {
      if (evento.key === 'Escape') setAbierto(false)
    }
    document.addEventListener('mousedown', alPulsarFuera)
    document.addEventListener('keydown', alPulsarTecla)
    return () => {
      document.removeEventListener('mousedown', alPulsarFuera)
      document.removeEventListener('keydown', alPulsarTecla)
    }
  }, [abierto])

  return (
    <div ref={contenedor} className="relative">
      <button
        type="button"
        aria-label={etiqueta}
        aria-haspopup="menu"
        aria-expanded={abierto}
        disabled={deshabilitado}
        onClick={() => setAbierto((a) => !a)}
        className={`flex items-center justify-center rounded-lg border border-line bg-surface text-text-secondary hover:bg-marfil disabled:opacity-50 ${
          compacto ? 'h-8 w-8' : 'h-11 w-11'
        }`}
      >
        <MoreVertical size={compacto ? 16 : 18} aria-hidden="true" />
      </button>

      {abierto && (
        <div
          role="menu"
          className={`absolute right-0 top-full z-20 mt-1 ${ancho} overflow-hidden rounded-lg border border-line bg-surface py-1 shadow-lg`}
        >
          {children(() => setAbierto(false))}
        </div>
      )}
    </div>
  )
}

export function OpcionMenu({
  icono,
  children,
  onClick,
  peligro = false,
}: {
  icono: ReactNode
  children: ReactNode
  onClick: () => void
  peligro?: boolean
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`flex w-full items-center gap-2 px-3 py-2 text-left font-body text-sm hover:bg-marfil ${peligro ? 'text-danger' : 'text-ink'}`}
    >
      <span className={peligro ? 'text-danger' : 'text-text-secondary'} aria-hidden="true">
        {icono}
      </span>
      {children}
    </button>
  )
}
