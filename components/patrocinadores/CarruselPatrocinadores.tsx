'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { agruparPatrocinadores, type PatrocinadorVisible } from '@/lib/patrocinadores'

/**
 * Medidas de cada variante. `login` (feature #813): hasta 4 a la vez — 2 por
 * debajo de `sm` —, 80 px mínimo por logotipo y 56 px de alto (80 px desde
 * `sm`). `pie` (feature #815, franja al final de las pantallas de la app):
 * más bajos y más a la vez — hasta 8, 3 por debajo de `sm`, 96 px mínimo —,
 * 40 px de alto (48 px desde `sm`) y 32 px con poca altura de pantalla.
 */
export const VARIANTES_CARRUSEL = {
  login: { maximo: 4, maximoMovil: 2, anchoMinimoPx: 80, alto: 'h-14 sm:h-20' },
  pie: { maximo: 8, maximoMovil: 3, anchoMinimoPx: 96, alto: 'h-10 sm:h-12 [@media(max-height:500px)]:h-8' },
} as const
/** Recorrido horizontal mínimo de un dedo para que cuente como deslizar. */
export const DESLIZAMIENTO_MINIMO_PX = 40
/** Tiempo que se ve cada grupo antes de pasar al siguiente. */
export const INTERVALO_CARRUSEL_MS = 5000

function coincide(consulta: string): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(consulta).matches
}

export type VarianteCarrusel = keyof typeof VARIANTES_CARRUSEL

type CarruselPatrocinadoresProps = {
  patrocinadores: PatrocinadorVisible[]
  /** `login` por defecto; `pie` en la franja de `PatrocinadoresPie` (feature #815). */
  variante?: VarianteCarrusel
}

/**
 * Logotipos de los patrocinadores activos (feature #813, login; desde la
 * #815, también la franja del pie con `variante="pie"`). Cuántos se ven a
 * la vez depende del ancho real del contenedor (`ResizeObserver`), hasta el
 * máximo de la variante (`VARIANTES_CARRUSEL`). Si caben todos, fila estática; si no, carrusel por grupos que
 * pasa de grupo cada `INTERVALO_CARRUSEL_MS` con un deslizamiento
 * horizontal dentro de una caja `overflow-hidden` (no desplaza la página).
 *
 * El avance automático se pausa con el ratón encima o el foco dentro, y se
 * detiene del todo al elegir un grupo con los puntos o al tocarlo; con
 * «reducir animaciones» del sistema no hay ni avance ni transición, solo
 * los puntos. En pantallas táctiles, deslizar el dedo en horizontal pasa
 * al grupo siguiente o al anterior (sin dar la vuelta); el desplazamiento
 * vertical de la página sigue funcionando (`touch-pan-y`) y el toque que
 * termina un deslizamiento no abre el enlace que haya debajo. Los grupos que no se ven son `inert`: el tabulador y los
 * lectores de pantalla no llegan a sus enlaces.
 *
 * Cada logotipo enlaza a la web del patrocinador en una pestaña nueva
 * (`rel="noopener noreferrer"`) salvo con «Al pulsar el logotipo: Nada».
 */
export default function CarruselPatrocinadores({ patrocinadores, variante = 'login' }: CarruselPatrocinadoresProps) {
  const { maximo, maximoMovil, anchoMinimoPx, alto } = VARIANTES_CARRUSEL[variante]
  const ref = useRef<HTMLDivElement>(null)
  const [capacidad, setCapacidad] = useState<number>(maximo)
  const [indice, setIndice] = useState(0)
  const [pausado, setPausado] = useState(false)
  const [detenido, setDetenido] = useState(false)
  const [reducido, setReducido] = useState(false)
  const inicioToque = useRef<{ x: number; y: number } | null>(null)
  const recienDeslizado = useRef(false)

  // Se vuelve a medir al cambiar el ancho (girar el móvil, redimensionar...).
  useEffect(() => {
    const el = ref.current
    if (!el) return

    function medir() {
      if (!el || el.clientWidth === 0) return
      const tope = coincide('(min-width: 640px)') ? maximo : maximoMovil
      setCapacidad(Math.max(1, Math.min(tope, Math.floor(el.clientWidth / anchoMinimoPx))))
    }

    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [maximo, maximoMovil, anchoMinimoPx])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const consulta = window.matchMedia('(prefers-reduced-motion: reduce)')
    const actualizar = () => setReducido(consulta.matches)
    actualizar()
    consulta.addEventListener?.('change', actualizar)
    return () => consulta.removeEventListener?.('change', actualizar)
  }, [])

  const grupos = agruparPatrocinadores(patrocinadores, capacidad)
  const total = grupos.length
  const actual = Math.min(indice, total - 1)
  const automatico = total > 1 && !pausado && !detenido && !reducido

  useEffect(() => {
    if (!automatico) return
    const id = window.setInterval(() => setIndice((i) => (Math.min(i, total - 1) + 1) % total), INTERVALO_CARRUSEL_MS)
    return () => window.clearInterval(id)
  }, [automatico, total])

  const alSalirFoco = useCallback((e: React.FocusEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPausado(false)
  }, [])

  function alEmpezarToque(e: React.TouchEvent) {
    const toque = e.touches[0]
    inicioToque.current = toque ? { x: toque.clientX, y: toque.clientY } : null
    recienDeslizado.current = false
  }

  function alTerminarToque(e: React.TouchEvent) {
    const inicio = inicioToque.current
    const toque = e.changedTouches[0]
    inicioToque.current = null
    if (!inicio || !toque) return
    const dx = toque.clientX - inicio.x
    const dy = toque.clientY - inicio.y
    if (Math.abs(dx) < DESLIZAMIENTO_MINIMO_PX || Math.abs(dx) <= Math.abs(dy)) return
    recienDeslizado.current = true
    setDetenido(true)
    setIndice(Math.max(0, Math.min(total - 1, actual + (dx < 0 ? 1 : -1))))
  }

  if (patrocinadores.length === 0) return null

  // Un único árbol para la fila estática y el carrusel: el contenedor medido
  // (`ref`) es siempre el mismo nodo, así que el ResizeObserver no se queda
  // observando uno desmontado al pasar de un modo a otro.
  const carrusel = total > 1
  return (
    <section
      aria-label="Patrocinadores"
      aria-roledescription={carrusel ? 'carrusel' : undefined}
      className="flex flex-col items-center gap-2"
      onMouseEnter={() => setPausado(true)}
      onMouseLeave={() => setPausado(false)}
      onFocus={() => setPausado(true)}
      onBlur={alSalirFoco}
      onPointerDown={(e) => {
        if (e.pointerType === 'touch') setDetenido(true)
      }}
    >
      <div
        ref={ref}
        className={`w-full overflow-hidden ${carrusel ? 'touch-pan-y' : ''}`}
        onTouchStart={carrusel ? alEmpezarToque : undefined}
        onTouchEnd={carrusel ? alTerminarToque : undefined}
        onClickCapture={(e) => {
          if (!recienDeslizado.current) return
          recienDeslizado.current = false
          e.preventDefault()
          e.stopPropagation()
        }}
      >
        <div
          aria-live={carrusel ? (automatico ? 'off' : 'polite') : undefined}
          className="flex transition-transform duration-500 ease-out motion-reduce:transition-none"
          style={carrusel ? { transform: `translateX(-${actual * 100}%)` } : undefined}
        >
          {grupos.map((grupo, i) => (
            <div
              key={grupo[0].id}
              role={carrusel ? 'group' : undefined}
              aria-roledescription={carrusel ? 'grupo' : undefined}
              aria-label={carrusel ? `${i + 1} de ${total}` : undefined}
              inert={i !== actual}
              className="flex w-full shrink-0 items-center justify-center"
            >
              {grupo.map((p) => (
                <Logo key={p.id} patrocinador={p} capacidad={capacidad} alto={alto} />
              ))}
            </div>
          ))}
        </div>
      </div>

      {carrusel && (
        <div className="flex items-center">
          {grupos.map((grupo, i) => (
            <button
              key={grupo[0].id}
              type="button"
              aria-label={`Grupo ${i + 1} de ${total}`}
              aria-current={i === actual ? 'true' : undefined}
              onClick={() => {
                setIndice(i)
                setDetenido(true)
              }}
              className="p-1.5"
            >
              <span className={`block h-2 w-2 rounded-full ${i === actual ? 'bg-club' : 'bg-line'}`} />
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

function Logo({ patrocinador, capacidad, alto }: { patrocinador: PatrocinadorVisible; capacidad: number; alto: string }) {
  const { nombre, logoUrl, web, destinoLogo } = patrocinador
  const imagen = (
    // eslint-disable-next-line @next/next/no-img-element -- logotipo guardado en Storage
    <img src={logoUrl} alt={nombre} className="max-h-full max-w-full object-contain" />
  )
  return (
    <div className={`flex shrink-0 items-center justify-center px-1 ${alto}`} style={{ width: `${100 / capacidad}%` }}>
      {destinoLogo === 'web' ? (
        <a href={web} target="_blank" rel="noopener noreferrer" className="flex h-full max-w-full items-center justify-center">
          {imagen}
          <span className="sr-only"> (se abre en una pestaña nueva)</span>
        </a>
      ) : (
        imagen
      )}
    </div>
  )
}
