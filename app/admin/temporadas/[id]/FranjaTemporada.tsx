import { CalendarDays } from 'lucide-react'
import StatusBadge from '@/components/ui/StatusBadge'
import { estadoTemporada, type TemporadaResumen } from '@/lib/temporadas/datosTemporada'
import { fechaCortaDeDia } from '@/lib/formatoFecha'

const TONO_ESTADO = { Activa: 'exito', Inactiva: 'neutral', Cerrada: 'neutral' } as const

/**
 * Franja de la temporada consultada (feature #749, mockup
 * `docs/mockups/seasons/Temporadas_Desktop.png`): nombre, estado (con
 * texto, no solo color), fechas y la ayuda; a la derecha, separada por un
 * borde, la indicación de que se cambia de temporada en el selector.
 */
export default function FranjaTemporada({ temporada }: { temporada: TemporadaResumen }) {
  const estado = estadoTemporada(temporada)

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-line bg-club/5 p-5 md:flex-row md:items-center">
      <div className="flex flex-1 items-start gap-4">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-club/10 text-club" aria-hidden="true">
          <CalendarDays size={28} />
        </span>
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-2xl font-bold uppercase leading-tight text-ink">{temporada.nombre}</h2>
            <StatusBadge label={estado} tono={TONO_ESTADO[estado]} />
          </div>
          <p className="font-body text-sm text-text-secondary">
            {fechaCortaDeDia(temporada.fecha_inicio)} – {fechaCortaDeDia(temporada.fecha_fin)}
          </p>
          <p className="font-body text-sm text-text-secondary">
            Aquí puedes configurar la temporada, los organizadores con los que se trabaja, los equipos y las competiciones.
          </p>
        </div>
      </div>
      <p className="flex items-center gap-3 border-line font-body text-sm text-text-secondary md:max-w-[220px] md:border-l md:pl-6">
        <CalendarDays size={20} className="shrink-0" aria-hidden="true" />
        Selecciona otra temporada en el selector superior
      </p>
    </section>
  )
}
