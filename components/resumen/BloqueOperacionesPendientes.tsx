import { ReactNode } from 'react'
import { TriangleAlert, Bell, Send, ListChecks, ChevronRight, ArrowRight } from 'lucide-react'
import StatusBadge from '@/components/ui/StatusBadge'
import type { OperacionesPendientesConteo, OperacionesPendientesTipo } from '@/lib/resumen/obtenerOperacionesPendientes'

type BloqueOperacionesPendientesProps = {
  conteo: OperacionesPendientesConteo
  hrefOperaciones: string
}

type Tono = 'error' | 'advertencia' | 'neutral' | 'info'

const FILAS: { tipo: OperacionesPendientesTipo; singular: string; plural: string; subtitulo: string; icono: ReactNode; tono: Tono }[] = [
  {
    tipo: 'incidencia',
    singular: 'incidencia',
    plural: 'incidencias',
    subtitulo: 'Reportadas por entrenadores o familias',
    icono: <TriangleAlert size={20} strokeWidth={1.75} />,
    tono: 'error',
  },
  {
    tipo: 'alerta',
    singular: 'alerta',
    plural: 'alertas',
    subtitulo: 'Generadas automáticamente por el sistema',
    icono: <Bell size={20} strokeWidth={1.75} />,
    tono: 'advertencia',
  },
  {
    tipo: 'solicitud',
    singular: 'solicitud',
    plural: 'solicitudes',
    subtitulo: 'Enviadas por entrenadores o familias',
    icono: <Send size={20} strokeWidth={1.75} />,
    tono: 'neutral',
  },
  {
    tipo: 'tarea',
    singular: 'tarea',
    plural: 'tareas',
    subtitulo: 'Creadas por administración',
    icono: <ListChecks size={20} strokeWidth={1.75} />,
    tono: 'info',
  },
]

// Mismo criterio de tono que `TONOS_TIPO`/`TIPO_INFO` de
// app/admin/operaciones/OperacionesExplorer.tsx — se reutiliza el color ya
// asociado a cada tipo en vez de inventar uno nuevo para este bloque.
const CIRCULO: Record<Tono, string> = {
  error: 'bg-danger/10 text-danger',
  advertencia: 'bg-competicion/20 text-ink',
  neutral: 'bg-line/40 text-text-secondary',
  info: 'bg-info/10 text-info',
}

const TEXTO: Record<Tono, string> = {
  error: 'text-danger',
  advertencia: 'text-ink',
  neutral: 'text-ink',
  info: 'text-info',
}

/**
 * Bloque "Operaciones pendientes" del Resumen de Administración —
 * componente contractual, ver docs/DESIGN.md §"Resumen (épica #377)", mockup
 * `public/components/operacionesPendientes.png` (issue #381). El mockup
 * mostraba "cancelaciones/reasignaciones/incidencias", categorías que no
 * existen en `operaciones` — por decisión explícita del usuario, las 4 filas
 * son los tipos reales de `operaciones` (incidencia/alerta/solicitud/tarea,
 * en ese orden), reutilizando el icono y tono ya asociados a cada tipo en
 * `OperacionesExplorer.tsx`. Cabecera propia (no `InfoBlock`), mismo criterio
 * ligero que `BloqueHoyEnElClub` (Inter sin mayúsculas).
 */
export default function BloqueOperacionesPendientes({ conteo, hrefOperaciones }: BloqueOperacionesPendientesProps) {
  const total = FILAS.reduce((suma, fila) => suma + conteo[fila.tipo], 0)

  return (
    <div className="rounded-lg border border-line bg-surface p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div className="flex items-center gap-3">
          <TriangleAlert size={22} strokeWidth={1.75} className="shrink-0 text-danger" aria-hidden="true" />
          <h3 className="font-body text-base font-bold text-ink">Operaciones pendientes</h3>
        </div>
        <StatusBadge label={`${total} ${total === 1 ? 'abierta' : 'abiertas'}`} tono="error" />
      </div>

      <div>
        {FILAS.map((fila) => (
          <a
            key={fila.tipo}
            href={`${hrefOperaciones}?tipo=${fila.tipo}`}
            className="flex items-center gap-3 border-b border-line py-3 last:border-b-0 hover:bg-marfil"
          >
            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${CIRCULO[fila.tono]}`} aria-hidden="true">
              {fila.icono}
            </span>

            <div className="min-w-0 flex-1">
              <p className="font-body text-sm font-semibold text-ink">
                <span className={TEXTO[fila.tono]}>{conteo[fila.tipo]}</span> {conteo[fila.tipo] === 1 ? fila.singular : fila.plural}
              </p>
              <p className="truncate font-body text-xs text-text-secondary">{fila.subtitulo}</p>
            </div>

            <ChevronRight size={18} strokeWidth={1.75} className="shrink-0 text-text-secondary" aria-hidden="true" />
          </a>
        ))}
      </div>

      {/* mt-1/-mb-3/min-h-11: área táctil ≥44px (issue #399), ver el mismo
          comentario en BloqueHoyEnElClub. */}
      <a
        href={hrefOperaciones}
        className="mt-1 -mb-3 flex min-h-11 items-center gap-1 font-body text-sm font-medium text-club hover:underline"
      >
        Ir a operaciones
        <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
      </a>
    </div>
  )
}
