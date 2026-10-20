import { ReactNode } from 'react'
import { MessageSquareMore, TriangleAlert, Bell, Send, ListChecks, ArrowRight } from 'lucide-react'

type BloqueOperacionesAvisosProps = {
  /** Pantalla de Operaciones ("Ver todas"); cada tarjeta añade `?tipo=<tipo>` para abrir su pestaña. */
  hrefOperaciones: string
}

type TipoOperacion = 'incidencia' | 'alerta' | 'solicitud' | 'tarea'

// Mismos tipos, orden, icono y tono que `BloqueOperacionesPendientes`
// (components/resumen/) y `TIPO_INFO`/`TONOS_TIPO` de
// app/admin/operaciones/OperacionesExplorer.tsx — solo existen los 4 tipos
// reales de `operaciones` (issue #528: el mockup rotula
// Incidencia/Solicitud/Sugerencia/Historial, pero "Sugerencia" no es un tipo
// y no se crea uno nuevo, decisión explícita del usuario).
const TARJETAS: { tipo: TipoOperacion; titulo: string; subtitulo: string; icono: ReactNode; clases: string; iconoClase: string }[] = [
  {
    tipo: 'incidencia',
    titulo: 'Incidencia',
    subtitulo: 'Material, pabellón…',
    icono: <TriangleAlert size={26} strokeWidth={1.75} />,
    clases: 'border-danger/30 bg-danger/5',
    iconoClase: 'text-danger',
  },
  {
    tipo: 'alerta',
    titulo: 'Alerta',
    subtitulo: 'Avisos del sistema',
    icono: <Bell size={26} strokeWidth={1.75} />,
    clases: 'border-competicion/50 bg-competicion/10',
    iconoClase: 'text-ink',
  },
  {
    tipo: 'solicitud',
    titulo: 'Solicitud',
    subtitulo: 'Recursos o cambios',
    icono: <Send size={26} strokeWidth={1.75} />,
    clases: 'border-line bg-line/20',
    iconoClase: 'text-text-secondary',
  },
  {
    tipo: 'tarea',
    titulo: 'Tarea',
    subtitulo: 'Gestión del club',
    icono: <ListChecks size={26} strokeWidth={1.75} />,
    clases: 'border-info/30 bg-info/5',
    iconoClase: 'text-info',
  },
]

/**
 * Bloque "Operaciones / Avisos" del nuevo dashboard de Entrenador (issue
 * #528, mockup docs/mockups/components/operacionesAvisos.png) — accesos rápidos a
 * cada tipo de operación, sin conteos ni listado propio. "Ver todas" lleva a
 * la pantalla de Operaciones y cada tarjeta a su pestaña (`?tipo=`, ya
 * soportado por `OperacionesExplorer`). Entrega aislada, igual que
 * `BloqueHoyEntrenador`/`MensajeEntrenadorEditable`: la monta la issue #525.
 * Ver docs/DESIGN.md §"BloqueOperacionesAvisos".
 */
export default function BloqueOperacionesAvisos({ hrefOperaciones }: BloqueOperacionesAvisosProps) {
  return (
    <div className="rounded-lg border border-line bg-surface p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div className="flex items-center gap-3">
          <MessageSquareMore size={28} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
          <h3 className="font-body text-base font-bold text-ink">Operaciones / Avisos</h3>
        </div>
        {/* min-h-11: área táctil ≥44px (issue #399). */}
        <a href={hrefOperaciones} className="flex min-h-11 items-center gap-1 font-body text-sm font-medium text-club hover:underline">
          Ver todas
          <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
        </a>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {TARJETAS.map((tarjeta) => (
          <a
            key={tarjeta.tipo}
            href={`${hrefOperaciones}?tipo=${tarjeta.tipo}`}
            className={`flex min-w-0 flex-col items-center gap-1.5 rounded-lg border px-1.5 py-3 text-center hover:brightness-95 ${tarjeta.clases}`}
          >
            <span className={tarjeta.iconoClase} aria-hidden="true">
              {tarjeta.icono}
            </span>
            <span className="font-body text-sm font-semibold text-ink">{tarjeta.titulo}</span>
            <span className="line-clamp-2 font-body text-[11px] leading-tight text-text-secondary">{tarjeta.subtitulo}</span>
          </a>
        ))}
      </div>
    </div>
  )
}
