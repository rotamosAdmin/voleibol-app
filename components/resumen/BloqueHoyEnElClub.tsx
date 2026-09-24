import { CalendarDays, ChevronRight, MapPin } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import StatusBadge from '@/components/ui/StatusBadge'
import type { AgendaHoyEntrada, AgendaHoyTipo } from '@/lib/resumen/obtenerAgendaHoy'

type BloqueHoyEnElClubProps = {
  fechaLarga: string
  entradas: AgendaHoyEntrada[]
  hrefCuadrante: string
  /** Alto explícito en px, calculado por `ResumenGridPrincipal` (issue #427) para igualar la columna derecha del Resumen. Sin definir: alto natural (móvil, o antes de que corra esa medición). */
  alturaMaxima?: number
}

const ETIQUETA_TIPO: Record<AgendaHoyTipo, string> = {
  entrenamiento: 'Entrenamiento',
  partido: 'Partido',
  cancelado: 'Cancelado',
}

const TONO_TIPO: Record<AgendaHoyTipo, 'exito' | 'advertencia' | 'error'> = {
  entrenamiento: 'exito',
  partido: 'advertencia',
  cancelado: 'error',
}

const BARRA_TIPO: Record<AgendaHoyTipo, string> = {
  entrenamiento: 'bg-success',
  partido: 'bg-competicion',
  cancelado: 'bg-danger',
}

/**
 * Bloque "Hoy en el club" del Resumen de Administración — componente
 * contractual, ver docs/DESIGN.md §"Resumen (épica #377)", mockup
 * `public/components/hoyEnElClub.png` (issue #380). Cabecera propia (no
 * `InfoBlock`): el título va en Inter, sin mayúsculas — a diferencia del
 * resto de cabeceras del sistema (Oswald/mayúsculas), así lo pide el
 * mockup y el resto de bloques de Resumen sigue el mismo criterio más
 * ligero (KpiCard, issue #379). No sustituye al Cuadrante, solo lo resume
 * (issue #380): el CTA final enlaza a `/admin/cuadrante`, que ya resalta
 * "Hoy" con `StatusBadge` (ver `lib/calendario/obtenerSemanaEntrenamientos.tsx`).
 */
export default function BloqueHoyEnElClub({ fechaLarga, entradas, hrefCuadrante, alturaMaxima }: BloqueHoyEnElClubProps) {
  return (
    <div
      className="flex flex-col rounded-lg border border-line bg-surface p-4 md:p-6"
      style={alturaMaxima !== undefined ? { height: alturaMaxima } : undefined}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-club text-white" aria-hidden="true">
            <CalendarDays size={20} strokeWidth={1.75} />
          </span>
          <h3 className="font-body text-base font-bold text-ink">Hoy en el club</h3>
        </div>
        <div className="flex items-center gap-3">
          <span className="font-body text-sm text-text-secondary">{fechaLarga}</span>
          <StatusBadge label={`${entradas.length} ${entradas.length === 1 ? 'sesión' : 'sesiones'}`} tono="exito" />
        </div>
      </div>

      {/* flex-1 + min-h-0 + overflow-y-auto: dentro del alto explícito que
          fija `alturaMaxima` (issue #427, ver `ResumenGridPrincipal`), la
          lista ocupa el espacio disponible y hace scroll si las sesiones de
          hoy no caben — la cabecera y el CTA de abajo quedan fijos. */}
      <div className={entradas.length === 0 ? 'flex-1' : '-mx-1 min-h-0 flex-1 overflow-y-auto px-1'}>
        {entradas.length === 0 ? (
          <EmptyState
            compacta
            icono={<CalendarDays size={32} className="text-club" />}
            titulo="Sin actividad hoy"
            descripcion="No hay entrenamientos ni partidos programados para hoy."
          />
        ) : (
          entradas.map((entrada) => (
            <div key={entrada.id} className="flex items-center gap-3 border-b border-line py-3 last:border-b-0">
              <div className="flex w-12 shrink-0 flex-col font-body text-xs leading-tight">
                <span className="font-semibold text-ink">{entrada.horaInicio}</span>
                <span className="text-text-secondary">{entrada.horaFin}</span>
              </div>

              <span className={`h-8 w-1.5 shrink-0 rounded-full ${BARRA_TIPO[entrada.tipo]}`} aria-hidden="true" />

              <div className="min-w-0 flex-1">
                <p className="truncate font-body text-sm font-semibold text-ink">
                  {entrada.equipoNombre} · {entrada.detalle}
                </p>
                {entrada.lugar && (
                  <p className="mt-0.5 flex items-center gap-1 truncate font-body text-xs text-text-secondary">
                    <MapPin size={14} strokeWidth={2.5} className="shrink-0" aria-hidden="true" />
                    {entrada.lugar}
                  </p>
                )}
              </div>

              <StatusBadge label={ETIQUETA_TIPO[entrada.tipo]} tono={TONO_TIPO[entrada.tipo]} />
              {/* Solo visual, como en el mockup — la issue #380 solo pide acceso al Cuadrante completo (CTA de abajo), no navegación por fila. */}
              <ChevronRight size={18} strokeWidth={1.75} className="shrink-0 text-text-secondary" aria-hidden="true" />
            </div>
          ))
        )}
      </div>

      {/* mt-1/-mb-3/min-h-11: área táctil ≥44px (issue #399) sin mover el
          texto — el padding vertical que crea la altura se compensa con
          margen negativo para que el hueco visible antes/después del
          enlace siga siendo el mismo que con el `mt-4` original. */}
      <a
        href={hrefCuadrante}
        className="mt-1 -mb-3 flex min-h-11 items-center gap-1 font-body text-sm font-medium text-club hover:underline"
      >
        Ver todo el cuadrante de hoy
        <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
      </a>
    </div>
  )
}
