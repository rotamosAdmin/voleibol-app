'use client'

import { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import DiaColumnaCuadrante, { type CuadranteDia } from '@/components/ui/DiaColumnaCuadrante'
import { alturaTotalCuadrante, calcularEjeHorario, formatoHora, marcasHoraCuadrante, posicionVertical } from '@/lib/ejeHorarioCuadrante'

type WeekGridMobileProps = {
  dias: CuadranteDia[]
  mensajeVacio?: string
}

// Distancia mínima de arrastre horizontal, en píxeles, para contar como
// swipe en vez de un toque/scroll vertical accidental.
const UMBRAL_SWIPE_PX = 40

/**
 * Vista móvil del cuadrante (issue #219): un único día a pantalla completa,
 * con la misma franja horaria que WeekGridDesktop (eje compartido vía
 * lib/ejeHorarioCuadrante.ts) y navegación entre días de la semana YA
 * CARGADA mediante flechas o swipe horizontal — no cruza a la semana
 * anterior/siguiente, eso lo sigue haciendo WeekSelector (arriba, en la
 * página). Empieza en el día marcado `esHoy` si está entre los `dias`
 * recibidos (semana actual), si no en el primero.
 *
 * Sin transform/animación de arrastre a propósito: solo se compara la
 * posición táctil de inicio y fin en touchend, así no hace falta
 * `overflow-hidden` en el contenedor — evita el mismo problema que ya
 * documenta TrainingCard en docs/DESIGN.md §10 (un overflow-hidden se traga
 * el popover del entrenador, que es un hijo `absolute` fuera de la caja).
 */
export default function WeekGridMobile({ dias, mensajeVacio }: WeekGridMobileProps) {
  const indiceInicial = Math.max(
    0,
    dias.findIndex((d) => d.esHoy)
  )
  const [indice, setIndice] = useState(indiceInicial)
  const inicioTactilX = useRef<number | null>(null)

  const diaActual = dias[indice]
  // Eje de toda la semana, no del día visible: así no cambia de altura al
  // navegar entre días en móvil y coincide con el de escritorio (bugfix #561).
  const eje = calcularEjeHorario(dias.flatMap((d) => d.eventos))
  const marcasHora = marcasHoraCuadrante(eje)

  function irA(nuevoIndice: number) {
    setIndice(Math.min(Math.max(nuevoIndice, 0), dias.length - 1))
  }

  function alTocar(e: React.TouchEvent) {
    inicioTactilX.current = e.touches[0].clientX
  }

  function alSoltar(e: React.TouchEvent) {
    if (inicioTactilX.current === null) return
    const delta = e.changedTouches[0].clientX - inicioTactilX.current
    inicioTactilX.current = null
    if (delta <= -UMBRAL_SWIPE_PX) irA(indice + 1)
    else if (delta >= UMBRAL_SWIPE_PX) irA(indice - 1)
  }

  if (!diaActual) return null

  return (
    <div className="rounded-lg border border-line">
      <div className="flex items-center justify-between gap-2 border-b border-line bg-surface px-2 py-2">
        <button
          type="button"
          onClick={() => irA(indice - 1)}
          disabled={indice === 0}
          aria-label="Día anterior"
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink hover:bg-marfil disabled:opacity-30"
        >
          <ChevronLeft size={18} />
        </button>
        <div className="flex-1 text-center">{diaActual.etiqueta}</div>
        <button
          type="button"
          onClick={() => irA(indice + 1)}
          disabled={indice === dias.length - 1}
          aria-label="Día siguiente"
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink hover:bg-marfil disabled:opacity-30"
        >
          <ChevronRight size={18} />
        </button>
      </div>

      <div className="grid" style={{ gridTemplateColumns: '3.5rem 1fr' }} onTouchStart={alTocar} onTouchEnd={alSoltar}>
        <div className="relative bg-surface" style={{ height: alturaTotalCuadrante(eje) }}>
          {marcasHora.map((m) => (
            <span
              key={m}
              className="absolute right-1.5 -translate-y-1/2 font-body text-[11px] text-text-secondary"
              style={{ top: posicionVertical(m, eje) }}
            >
              {formatoHora(m)}
            </span>
          ))}
        </div>

        <DiaColumnaCuadrante dia={diaActual} eje={eje} className="border-l border-line" mensajeVacio={mensajeVacio} />
      </div>
    </div>
  )
}
