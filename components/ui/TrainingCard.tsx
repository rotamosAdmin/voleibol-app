'use client'

import { ReactNode, useState } from 'react'
import { Zap } from 'lucide-react'

type TrainingCardProps = {
  /** Hora de inicio, p. ej. "17:30" — la posición vertical en el cuadrante (WeekGridDesktop/WeekGridMobile) ya indica la franja. */
  horaInicio: string
  /** Rango completo "desde–hasta", p. ej. "17:30–19:00" — solo para el popover, la cara de la tarjeta sigue mostrando horaInicio. */
  horaRango: string
  equipoNombre: string
  equipoHref?: string
  /** Ver lib/clasificacionEquipos.ts#coloresTipoLiga — valor CSS de `color-mix()`, para `style`, no una clase. */
  colorFondo: string
  /** Clase `border-l-*` ya resuelta. */
  colorBorde: string
  pabellonNombre?: string | null
  canchaNombre?: string | null
  entrenadorEtiqueta: string
  material?: string | null
  esPuntual?: boolean
  cancelada?: boolean
  motivoCancelacion?: string | null
  acciones?: ReactNode
}

/**
 * Tarjeta de un entrenamiento, posicionada por WeekGridDesktop/WeekGridMobile sobre el eje
 * horario real — ver docs/DESIGN.md §10 y public/NuevoCuadrante.png: fondo
 * opaco por tipo de liga (nunca traslúcido: se vería la cuadrícula por
 * detrás) con una franja lateral de 4px más saturada del mismo color,
 * esquinas poco redondeadas. Hora, equipo y pabellón/pista siempre
 * visibles — recortados con "…" si el carril es muy estrecho (varios
 * entrenamientos a la vez), nunca ocultos del todo: un hueco visible en
 * cuadrante debe significar que no hay entrenamiento, no que la
 * tarjeta se haya quedado en blanco. El detalle completo (horario,
 * equipo, pabellón/pista, entrenador, motivo de cancelación) aparece en
 * un popover al pasar el ratón o al pulsar/tocar (funciona igual en
 * móvil, donde no hay hover) — no solo el entrenador: cuando varias
 * tarjetas comparten franja horaria, es la única forma de leer el
 * entrenamiento entero. Un rayo relleno (`text-ink`, no un color de
 * categoría: se perdería sobre una tarjeta de su mismo color) junto a la
 * hora marca los entrenamientos puntuales — icono en vez de la palabra
 * "Puntual", que con la mayoría planificados dejaba de notarse (issue
 * #203, comprobación manual). El color de fondo
 * identifica el tipo de liga — nunca la categoría — con su leyenda en
 * components/cuadrante/LeyendaTiposLiga.tsx. Altura exacta a la franja
 * horaria real (`h-full`, sin mínimo forzado: un `min-height` por encima
 * de la caja real se come el hueco con el entrenamiento siguiente — ver
 * la nota en docs/DESIGN.md §10), así que el contenido va ajustado
 * (`leading-tight`, `p-1.5`) para caber incluso en franjas de 60 minutos.
 */
export default function TrainingCard({
  horaInicio,
  horaRango,
  equipoNombre,
  equipoHref,
  colorFondo,
  colorBorde,
  pabellonNombre,
  canchaNombre,
  entrenadorEtiqueta,
  material,
  esPuntual,
  cancelada,
  motivoCancelacion,
  acciones,
}: TrainingCardProps) {
  const [abierta, setAbierta] = useState(false)
  const lugar = [pabellonNombre, canchaNombre].filter(Boolean).join(' · ')

  function alTeclado(e: React.KeyboardEvent) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      setAbierta((v) => !v)
    }
  }

  const nombreEquipo = equipoHref ? (
    <a href={equipoHref} className="hover:underline" onClick={(e) => e.stopPropagation()}>
      {equipoNombre}
    </a>
  ) : (
    equipoNombre
  )

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => setAbierta((v) => !v)}
      onKeyDown={alTeclado}
      aria-expanded={abierta}
      style={{ backgroundColor: colorFondo }}
      className={`group relative flex h-full w-full cursor-pointer flex-col rounded border border-line border-l-4 ${colorBorde} p-1.5 ${
        cancelada ? 'opacity-60' : ''
      }`}
    >
      <div className="flex items-baseline justify-between gap-1">
        <span className="shrink-0 font-body text-xs font-semibold leading-tight text-ink">{horaInicio}</span>
        {esPuntual && (
          <span title="Puntual" aria-label="Puntual" className="shrink-0 text-ink">
            <Zap size={14} className="fill-current" aria-hidden="true" />
          </span>
        )}
      </div>

      <p className={`truncate font-body text-sm font-bold uppercase leading-tight text-ink ${cancelada ? 'line-through' : ''}`}>
        {nombreEquipo}
      </p>

      {lugar && <p className="truncate font-body text-xs leading-tight text-text-secondary">{lugar}</p>}

      {cancelada && <p className="truncate font-body text-xs leading-tight text-danger">Cancelado</p>}

      {acciones && (
        <div className="mt-auto" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          {acciones}
        </div>
      )}

      {/* Información completa del entrenamiento al pasar el ratón o al pulsar/tocar — ver docs/DESIGN.md §10. No solo el entrenador: cuando varias tarjetas comparten franja horaria, la cara de cada una puede quedar tan recortada que este popover es la única forma de leerlo entero. */}
      <div
        className={`pointer-events-none absolute left-0 top-full z-30 mt-1 w-max max-w-[14rem] rounded-lg border border-line bg-ink px-2 py-1.5 font-body text-xs text-white shadow-md ${
          abierta ? 'block' : 'hidden'
        } group-hover:block`}
      >
        <p className="font-semibold">{horaRango}</p>
        <p>{equipoNombre}{esPuntual ? ' · Puntual' : ''}</p>
        {lugar && <p className="text-white/80">{lugar}</p>}
        <p className="text-white/80">{entrenadorEtiqueta}</p>
        {material && <p className="text-white/80">{material}</p>}
        {cancelada && <p className="text-white/80">Cancelado{motivoCancelacion ? ` — Motivo: ${motivoCancelacion}` : ''}</p>}
      </div>
    </div>
  )
}
