import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'

type WeekSelectorProps = {
  rangoTexto: string
  onAnterior: () => void
  onSiguiente: () => void
  onHoy?: () => void
  /**
   * `completa` (por defecto): flechas con borde + rango + botón "Hoy" — usada
   * por Cuadrante (`SelectorSemanaCuadrante`). `compacta` (issue #439, mockup
   * `docs/mockups/components/miSemana.png`): rango + flechas sin borde, sin botón
   * "Hoy" — cabecera de `MiSemanaCard`, donde no cabe la variante completa en
   * una tarjeta estrecha. Prop nueva en vez de un componente aparte (mismo
   * criterio que `SelectorPabellonCancha`, issue #198): no se cambia nada
   * del comportamiento de los usos existentes.
   *
   * `campo` (feature #704, Partidos): un único campo con la anatomía de los
   * filtros de `FilterBar` (44 px, borde 1 px, radio 8 px) — `‹` | icono
   * `CalendarDays` + rango | `›`, separados por líneas; sin "Hoy" dentro
   * (lo pone quien lo monta, en el rótulo del campo).
   */
  variante?: 'completa' | 'compacta' | 'campo'
  /**
   * Feature #632: unidad que avanzan las flechas, para su nombre accesible
   * ("Semana anterior"/"Mes anterior") — la pantalla de Partidos navega
   * también por meses. Por defecto `'Semana'`, como hasta ahora.
   */
  unidad?: 'Semana' | 'Mes' | 'Jornada'
  /**
   * Feature #807 (Partidos, periodo Jornada): solo en `campo`, deshabilita
   * la flecha de un extremo (primera o última jornada). Por defecto, las
   * dos activas, como hasta ahora (semanas y meses no se acaban).
   */
  sinAnterior?: boolean
  sinSiguiente?: boolean
  /**
   * Feature #741 (panel de filtros de Partidos en móvil): solo en `campo`,
   * ocupa todo el ancho disponible y encoge con él (rango truncado si no
   * cabe; sin el icono por debajo de 400 px), para ir en una columna
   * estrecha. Por defecto, ancho mínimo de siempre.
   */
  fluido?: boolean
}

/**
 * Flechas + rango de fechas (+ botón "Hoy" en la variante `completa`) — ver
 * docs/DESIGN.md.
 */
export default function WeekSelector({
  rangoTexto,
  onAnterior,
  onSiguiente,
  onHoy,
  variante = 'completa',
  unidad = 'Semana',
  fluido = false,
  sinAnterior = false,
  sinSiguiente = false,
}: WeekSelectorProps) {
  if (variante === 'campo') {
    return (
      <div className="flex h-11 items-stretch overflow-hidden rounded-lg border border-line bg-surface">
        <button
          type="button"
          onClick={onAnterior}
          disabled={sinAnterior}
          aria-label={`${unidad} anterior`}
          className={`flex ${fluido ? 'w-9' : 'w-10'} shrink-0 items-center justify-center border-r border-line text-ink hover:bg-marfil hover:text-club disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent`}
        >
          <ChevronLeft size={18} strokeWidth={1.75} />
        </button>
        <span
          className={`flex items-center justify-center font-body text-sm text-ink ${fluido ? 'min-w-0 flex-1 gap-1.5 px-2' : 'min-w-[12rem] gap-2 px-3'}`}
        >
          <CalendarDays size={16} strokeWidth={1.75} className={`shrink-0 text-club ${fluido ? 'hidden min-[400px]:block' : ''}`} aria-hidden="true" />
          {fluido ? <span className="truncate">{rangoTexto}</span> : rangoTexto}
        </span>
        <button
          type="button"
          onClick={onSiguiente}
          disabled={sinSiguiente}
          aria-label={`${unidad} siguiente`}
          className={`flex ${fluido ? 'w-9' : 'w-10'} shrink-0 items-center justify-center border-l border-line text-ink hover:bg-marfil hover:text-club disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent`}
        >
          <ChevronRight size={18} strokeWidth={1.75} />
        </button>
      </div>
    )
  }

  if (variante === 'compacta') {
    return (
      <div className="flex items-center gap-2">
        <span className="text-sm font-medium font-body text-text-secondary">{rangoTexto}</span>
        <button
          type="button"
          onClick={onAnterior}
          aria-label={`${unidad} anterior`}
          className="flex h-6 w-6 items-center justify-center text-ink hover:text-club"
        >
          <ChevronLeft size={18} strokeWidth={1.75} />
        </button>
        <button
          type="button"
          onClick={onSiguiente}
          aria-label={`${unidad} siguiente`}
          className="flex h-6 w-6 items-center justify-center text-ink hover:text-club"
        >
          <ChevronRight size={18} strokeWidth={1.75} />
        </button>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={onAnterior}
        aria-label={`${unidad} anterior`}
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink hover:bg-marfil"
      >
        <ChevronLeft size={18} />
      </button>
      <span className="min-w-[11rem] text-center text-sm font-medium font-body text-ink">{rangoTexto}</span>
      <button
        type="button"
        onClick={onSiguiente}
        aria-label={`${unidad} siguiente`}
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink hover:bg-marfil"
      >
        <ChevronRight size={18} />
      </button>
      {onHoy && (
        <button
          type="button"
          onClick={onHoy}
          className="h-9 rounded-lg border border-line px-3 text-sm font-medium font-body text-ink hover:bg-marfil"
        >
          Hoy
        </button>
      )}
    </div>
  )
}
