import { CalendarDays } from 'lucide-react'
import { esEquipoDescanso, TEXTO_DESCANSA_JORNADA } from '@/lib/partidos/descanso'
import type { PartidoResultado } from '@/lib/competiciones/obtenerResultados'

/**
 * Lista compacta de partidos jugados — pestaña "Resultados" de
 * `DetalleClasificacionModal` (issue #467). Sin mockup propio (la #442 dejó
 * esta pestaña sin especificar): mismo criterio a mano que
 * `TablaClasificacionCompacta` en vez de forzar `DataTable`/componente
 * nuevo. El marcador en sets sigue la perspectiva del equipo propio
 * (`sets_favor`-`sets_contra`, ver `obtenerResultados.ts`) para no obligar
 * a leerlo contra `esLocal` — en verde si se ganó, en rojo si se perdió,
 * `text-text-secondary` si el proveedor no lo distinguió (partido
 * `finalizado` sin sets, p. ej. un backfill antiguo).
 *
 * Issue #518: con `jornada` conocida, se antepone a "vs"/"@" — mismo
 * criterio ya usado en `CalendarioPartidosCard`/`DetalleCalendarioPartidosModal`
 * (issue #488) para un partido con sets.
 */
export function ListaResultadosCompacta({ partidos }: { partidos: PartidoResultado[] }) {
  if (partidos.length === 0) {
    return <p className="font-body text-sm text-text-secondary">Sin resultados todavía.</p>
  }

  return (
    <ul className="divide-y divide-line">
      {partidos.map((partido) => {
        const haySets = partido.setsFavor !== null && partido.setsContra !== null
        const gano = haySets && partido.setsFavor! > partido.setsContra!
        const claseResultado = !haySets ? 'text-text-secondary' : gano ? 'text-club' : 'text-danger'

        return (
          <li key={partido.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
            <div className="min-w-0">
              <p className="truncate font-body text-sm font-medium text-ink">
                {partido.jornada && <span className="font-normal text-text-secondary">Jornada {partido.jornada} · </span>}
                {esEquipoDescanso(partido.rival) ? TEXTO_DESCANSA_JORNADA : `${partido.esLocal ? 'vs' : '@'} ${partido.rival}`}
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 font-body text-xs text-text-secondary">
                <CalendarDays size={14} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
                {formatearFechaCorta(partido.fechaHora)}
              </p>
            </div>
            <p className={`shrink-0 font-body text-sm font-bold ${claseResultado}`}>
              {haySets ? `${partido.setsFavor} - ${partido.setsContra}` : '—'}
            </p>
          </li>
        )
      })}
    </ul>
  )
}

function formatearFechaCorta(fechaHoraISO: string): string {
  return new Date(fechaHoraISO).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' })
}
