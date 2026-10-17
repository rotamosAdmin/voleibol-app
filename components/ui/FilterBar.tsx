import { ReactNode } from 'react'

type FilterBarFiltro = {
  id: string
  etiqueta: string
  icono?: ReactNode
  opciones: readonly { value: string; label: string }[]
}

type FilterBarProps = {
  filtros: readonly FilterBarFiltro[]
  valores: Record<string, string>
  onCambiar: (id: string, valor: string) => void
  resultados?: number
  /**
   * Feature #636: controles que van en la misma barra, a la izquierda de
   * los filtros (Partidos: intervalo y selector `‹ Hoy ›`). Con él, los
   * filtros y el contador se agrupan a la derecha; si no cabe todo en una
   * línea, se reparte en varias. Sin él, la barra queda como siempre.
   */
  inicio?: ReactNode
  /**
   * Feature #843 (Pabellones y canchas): acción de la misma barra, a la
   * derecha de los filtros (el botón «Nuevo pabellón» del mockup).
   */
  fin?: ReactNode
}

/**
 * Barra de filtros por pestaña — issue #276, mockup `F055_FilterBar.png` /
 * `F051_Personas_*.png`. Solo el subconjunto que usan las pantallas de
 * Personas (selects + contador de resultados): la variante ampliada del
 * mockup de componente (con "Ordenar por"/"Limpiar filtros") no la pide
 * ninguna pantalla todavía — no se añade sin un uso real.
 */
/** Clase del `<select>` de cada filtro — exportada para controles propios de `inicio` (feature #704). */
const CLASE_SELECT_BASE = 'h-11 rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none'

export const CLASE_SELECT_FILTRO = `${CLASE_SELECT_BASE} min-w-[160px]`

/** Misma anatomía a todo el ancho de su columna, sin ancho mínimo (feature #741, panel de filtros de Partidos en móvil). */
export const CLASE_SELECT_FILTRO_BLOQUE = `${CLASE_SELECT_BASE} w-full min-w-0`

/**
 * Rótulo + control de un filtro (feature #704, extraído de los selects de
 * esta barra): los controles propios que van en `inicio` (Partidos:
 * Periodo y el selector de semana/mes) usan la misma anatomía que los
 * filtros. `accion` va a la derecha del rótulo (p. ej. "Hoy").
 */
export function CampoFilterBar({
  etiqueta,
  icono,
  accion,
  children,
}: {
  etiqueta: string
  icono?: ReactNode
  accion?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="flex items-center gap-1.5 text-sm font-medium font-body text-ink">
        {icono}
        {etiqueta}
        {accion && <span className="ml-auto pl-3">{accion}</span>}
      </span>
      {children}
    </div>
  )
}

export default function FilterBar({ filtros, valores, onCambiar, resultados, inicio, fin }: FilterBarProps) {
  const selects = (
    <div className="flex flex-wrap gap-4">
      {filtros.map((filtro) => (
        <CampoFilterBar key={filtro.id} etiqueta={filtro.etiqueta} icono={filtro.icono}>
          <select
            value={valores[filtro.id] ?? ''}
            onChange={(e) => onCambiar(filtro.id, e.target.value)}
            className={CLASE_SELECT_FILTRO}
          >
            {filtro.opciones.map((opcion) => (
              <option key={opcion.value} value={opcion.value}>
                {opcion.label}
              </option>
            ))}
          </select>
        </CampoFilterBar>
      ))}
    </div>
  )

  const contador = resultados !== undefined && <p className="text-sm font-body text-text-secondary">{resultados} resultados</p>

  return (
    <div className="flex flex-wrap items-end justify-between gap-4 rounded-lg border border-line bg-surface p-4">
      {inicio ? (
        <>
          <div className="flex flex-wrap items-end gap-4">{inicio}</div>
          <div className="flex flex-wrap items-end gap-4">
            {selects}
            {contador && <div className="flex h-11 items-center">{contador}</div>}
          </div>
        </>
      ) : (
        <>
          {selects}
          {contador}
        </>
      )}
      {fin}
    </div>
  )
}
