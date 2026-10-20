import { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'

type KpiCardEstado = 'normal' | 'advertencia' | 'error'

type KpiCardProps = {
  /** Obligatorio salvo en `compacta`, que no lo muestra. */
  icono?: ReactNode
  titulo: string
  valor: string | number
  subtitulo?: string
  /** `normal` por defecto — mismo criterio de tono que `StatusBadge`/`DataCard`. */
  estado?: KpiCardEstado
  /** Si se pasa `href` o `onClick`, la tarjeta es clicable y muestra `ChevronRight`. */
  href?: string
  onClick?: () => void
  /**
   * Feature #753 (bloque «Equipos de la temporada», mockup
   * `docs/mockups/seasons/Temporadas_Desktop.png`): sin icono, subtítulo,
   * `ChevronRight` ni caja propia — rótulo pequeño + cifra — para ir como
   * celda de una franja única con divisores (la franja la pone quien la
   * monta) dentro de una tarjeta estrecha.
   */
  compacta?: boolean
  /**
   * Feature #843 (Pabellones y canchas, «Requieren atención»): caja teñida
   * del tono del `estado` (`error`: fondo y borde rojos suaves) para la
   * tarjeta que debe llamar la atención. Sin `estado` distinto de `normal`
   * no cambia nada.
   */
  resaltada?: boolean
}

const TONOS: Record<KpiCardEstado, { badge: string; valor: string }> = {
  normal: { badge: 'bg-club/10 text-club', valor: 'text-club' },
  advertencia: { badge: 'bg-competicion/20 text-ink', valor: 'text-ink' },
  error: { badge: 'bg-danger/10 text-danger', valor: 'text-danger' },
}

/**
 * Tarjeta de indicador (KPI) reutilizable — componente contractual, ver
 * docs/DESIGN.md §10 "KpiCard", mockup `docs/mockups/components/kpis.png`
 * (issue #379, épica #377). No conoce el dominio: quien llama traduce su
 * métrica de negocio a `icono`/`titulo`/`valor`/`subtitulo`/`estado`.
 */
export default function KpiCard({ icono, titulo, valor, subtitulo, estado = 'normal', href, onClick, compacta = false, resaltada = false }: KpiCardProps) {
  const clicable = Boolean(href || onClick)
  const tono = TONOS[estado]

  const contenido = compacta ? (
    <div className={`flex h-full flex-col justify-between gap-2 px-4 py-3 ${clicable ? 'hover:bg-club/10' : ''}`}>
      <p className="font-body text-xs font-medium text-ink">{titulo}</p>
      <p className={`font-display text-3xl font-bold leading-none ${tono.valor}`}>{valor}</p>
    </div>
  ) : (
    <div
      className={`flex h-full items-center justify-between gap-3 rounded-lg border p-4 ${
        resaltada && estado === 'error' ? 'border-danger/40 bg-danger/10' : 'border-line bg-surface'
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-3">
          <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${tono.badge}`} aria-hidden="true">
            {icono}
          </span>
          <p className="min-w-0 flex-1 font-body text-sm font-medium text-ink">{titulo}</p>
        </div>
        <p className={`mt-3 font-display text-3xl font-bold ${tono.valor}`}>{valor}</p>
        {subtitulo && <p className="mt-1 font-body text-xs text-text-secondary">{subtitulo}</p>}
      </div>
      {clicable && <ChevronRight size={20} strokeWidth={1.75} className="shrink-0 text-text-secondary" aria-hidden="true" />}
    </div>
  )

  // h-full: en un grid de 2/4 columnas con títulos de distinta longitud (issue
  // #399), sin esto cada tarjeta solo mide lo que ocupa su contenido y las
  // filas quedan con alturas dispares aunque el grid ya estire la celda.
  if (href) {
    return (
      <a href={href} className="block h-full">
        {contenido}
      </a>
    )
  }

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className="block h-full w-full text-left">
        {contenido}
      </button>
    )
  }

  return contenido
}
