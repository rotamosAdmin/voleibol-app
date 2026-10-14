'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

/** Ancho máximo del popover (`max-w-[14rem]`, como el de `TrainingCard`), para que no se salga por la derecha. */
const ANCHO_POPOVER_PX = 224
const MARGEN_PANTALLA_PX = 8

type TextoRecortadoProps = {
  texto: string
  className?: string
}

/**
 * Texto de una línea recortado con «…» (`truncate`) que, solo cuando de
 * verdad no cabe, muestra el texto completo en un popover — feature #797,
 * primer uso: el nombre del equipo en `TablaClasificacionCompacta`. Mismo
 * estilo que el popover de `TrainingCard` en el Cuadrante (docs/DESIGN.md
 * §10).
 *
 * Se abre al pasar el ratón (solo ratón: en móvil el toque emula el hover y
 * lo cerraría el propio clic) y al pulsar/tocar o con Enter/Espacio; se
 * cierra al volver a pulsar, al pulsar fuera, al perder el foco o al hacer
 * scroll. Si cabe entero, es un `span` sin más (ni pulsable ni enfocable).
 *
 * El popover va a `document.body` con un portal y `position: fixed`, como
 * `Modal` (bugfix #687): dentro de la tabla lo recortarían el scroll
 * horizontal de la clasificación expandida o la tarjeta/modal que la
 * contiene.
 */
export default function TextoRecortado({ texto, className = '' }: TextoRecortadoProps) {
  const ref = useRef<HTMLSpanElement>(null)
  const id = useId()
  const [recortado, setRecortado] = useState(false)
  const [hover, setHover] = useState(false)
  const [fijado, setFijado] = useState(false)
  const [posicion, setPosicion] = useState({ left: 0, top: 0 })

  // Se vuelve a medir al cambiar el ancho (girar el móvil, plegar el sidebar...).
  useEffect(() => {
    const el = ref.current
    if (!el) return

    function medir() {
      if (el) setRecortado(el.scrollWidth > el.clientWidth)
    }

    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [texto])

  const abierto = recortado && (hover || fijado)

  useEffect(() => {
    if (!abierto) return

    function cerrar() {
      setHover(false)
      setFijado(false)
    }
    function alPulsarFuera(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) cerrar()
    }

    document.addEventListener('pointerdown', alPulsarFuera, true)
    window.addEventListener('scroll', cerrar, true)
    window.addEventListener('resize', cerrar)
    return () => {
      document.removeEventListener('pointerdown', alPulsarFuera, true)
      window.removeEventListener('scroll', cerrar, true)
      window.removeEventListener('resize', cerrar)
    }
  }, [abierto])

  function situar() {
    const caja = ref.current?.getBoundingClientRect()
    if (!caja) return
    const maximo = window.innerWidth - ANCHO_POPOVER_PX - MARGEN_PANTALLA_PX
    setPosicion({ left: Math.max(MARGEN_PANTALLA_PX, Math.min(caja.left, maximo)), top: caja.bottom + 4 })
  }

  function alternar() {
    situar()
    setFijado((v) => !v)
  }

  return (
    <>
      <span
        ref={ref}
        className={`truncate ${recortado ? 'cursor-pointer' : ''} ${className}`}
        {...(recortado && {
          role: 'button',
          tabIndex: 0,
          'aria-expanded': abierto,
          'aria-describedby': abierto ? id : undefined,
          onClick: (e: React.MouseEvent) => {
            e.stopPropagation()
            alternar()
          },
          onKeyDown: (e: React.KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              alternar()
            }
          },
          onBlur: () => setFijado(false),
          onPointerEnter: (e: React.PointerEvent) => {
            if (e.pointerType !== 'mouse') return
            situar()
            setHover(true)
          },
          onPointerLeave: (e: React.PointerEvent) => {
            if (e.pointerType === 'mouse') setHover(false)
          },
        })}
      >
        {texto}
      </span>
      {abierto &&
        createPortal(
          <div
            id={id}
            role="tooltip"
            style={{ left: posicion.left, top: posicion.top }}
            className="pointer-events-none fixed z-[60] w-max max-w-[14rem] rounded-lg border border-line bg-ink px-2 py-1.5 font-body text-xs font-normal text-white shadow-md"
          >
            {texto}
          </div>,
          document.body,
        )}
    </>
  )
}
