import { CalendarDays, SignalHigh } from 'lucide-react'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import type { ResumenSemanalDia } from '@/lib/resumen/obtenerResumenSemanal'

type BloqueResumenSemanalProps = {
  inicioSemana: string
  finSemana: string
  dias: ResumenSemanalDia[]
  totalEntrenamientos: number
  totalPartidos: number
}

function fechaCorta(fechaISO: string, conMes: boolean): string {
  const opciones: Intl.DateTimeFormatOptions = conMes ? { day: 'numeric', month: 'long' } : { day: 'numeric' }
  return new Date(`${fechaISO}T12:00:00`).toLocaleDateString('es-ES', opciones)
}

function rangoSemana(inicioSemana: string, finSemana: string): string {
  const mismoMes = inicioSemana.slice(0, 7) === finSemana.slice(0, 7)
  return mismoMes
    ? `${fechaCorta(inicioSemana, false)} – ${fechaCorta(finSemana, true)}`
    : `${fechaCorta(inicioSemana, true)} – ${fechaCorta(finSemana, true)}`
}

/**
 * Bloque "Esta semana" del Resumen de Administración — componente
 * contractual, ver docs/DESIGN.md §"Resumen (épica #377)", mockup
 * `public/components/resumenSemanal.png` (issue #383). Cabecera propia (no
 * `InfoBlock`), icono `SignalHigh` suelto (4 barras ascendentes, sin eje —
 * el mockup no tiene equivalente exacto en lucide-react; los iconos
 * `Chart*`/`BarChart*` con ese trazo solo llegan a 3 barras) + título "Esta
 * semana" en Inter sin mayúsculas, mismo criterio ligero que el resto de
 * bloques de esta épica. No es navegable (issue #383): siempre la semana
 * natural que contiene "hoy" — sin flechas de semana anterior/siguiente.
 * Día actual resaltado con fondo/borde `club` (recuadro, no solo texto,
 * como pide el mockup). Icono de "partidos" en el pie: `VolleyballIcon`
 * (no el escudo del club del mockup) — mismo criterio ya fijado por
 * `BloqueProximosPartidos` (issue #382) para el concepto "partido" en esta
 * épica. Aún no integrado en `app/admin/page.tsx` — solo en
 * `app/design-system` hasta la integración (issue #385).
 */
export default function BloqueResumenSemanal({
  inicioSemana,
  finSemana,
  dias,
  totalEntrenamientos,
  totalPartidos,
}: BloqueResumenSemanalProps) {
  return (
    <div className="rounded-lg border border-line bg-surface p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div className="flex items-center gap-3">
          <SignalHigh size={22} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
          <h3 className="font-body text-base font-bold text-ink">Esta semana</h3>
        </div>
        <span className="font-body text-sm text-text-secondary">{rangoSemana(inicioSemana, finSemana)}</span>
      </div>

      <div className="grid grid-cols-7 gap-2">
        {dias.map((dia) => (
          <div
            key={dia.fecha}
            className={`flex flex-col items-center gap-1 rounded-lg border p-2 ${
              dia.esHoy ? 'border-club bg-club/10' : 'border-line'
            }`}
          >
            <span className={`font-body text-xs font-medium ${dia.esHoy ? 'text-club' : 'text-text-secondary'}`}>
              {dia.letra}
            </span>
            <span className={`font-body text-lg font-bold ${dia.esHoy ? 'text-club' : 'text-ink'}`}>{dia.diaNumero}</span>
            <span className={`font-body text-sm font-semibold ${dia.esHoy ? 'text-club' : 'text-ink'}`}>
              {dia.entrenamientos}
            </span>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap gap-x-8 gap-y-3 border-t border-line pt-4">
        <div className="flex items-center gap-3">
          <CalendarDays size={22} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
          <div>
            <p className="font-body text-sm font-semibold text-ink">
              {totalEntrenamientos} {totalEntrenamientos === 1 ? 'entrenamiento' : 'entrenamientos'}
            </p>
            <p className="font-body text-xs text-text-secondary">Programados esta semana</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <VolleyballIcon size={22} className="shrink-0 text-club" aria-hidden="true" />
          <div>
            <p className="font-body text-sm font-semibold text-ink">
              {totalPartidos} {totalPartidos === 1 ? 'partido' : 'partidos'}
            </p>
            <p className="font-body text-xs text-text-secondary">Entre liga y amistosos</p>
          </div>
        </div>
      </div>
    </div>
  )
}
