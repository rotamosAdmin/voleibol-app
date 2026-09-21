import { ReactNode } from 'react'
import { MapPin, User } from 'lucide-react'
import VolleyballIcon from './VolleyballIcon'

type TrainingSessionHeaderProps = {
  /** P. ej. "Hoy, 17:00". */
  fechaEtiqueta: string
  equipoNombre: string
  pabellonNombre?: string | null
  canchaNombre?: string | null
  /**
   * Sustituye a `pabellonNombre`/`canchaNombre` cuando el lugar no es una
   * instalación propia del club (issue #347: partido de visitante, con
   * `partidos.lugar` en texto libre).
   */
  lugarTexto?: string | null
  /** Omitido en el detalle de un partido (issue #347): quien lo ve es siempre el propio entrenador, así que repetirlo no aporta nada. */
  entrenadorEtiqueta?: string
  estadoBadge?: ReactNode
  cancelada?: boolean
  motivoCancelacion?: string | null
  /**
   * Línea opcional bajo el nombre del equipo, antes del lugar — p. ej.
   * jornada/competición de un partido (issue #347). Las sesiones no la usan.
   */
  subtitulo?: ReactNode
}

/**
 * Cabecera de una sesión de entrenamiento ya iniciada (issue #224,
 * corrección), reutilizada también para el detalle de un partido (issue
 * #347, vía `subtitulo`/`lugarTexto`). Distinta de `TrainingCard`, que es
 * exclusiva de la lista de la pantalla Hoy: aquí no hay eje horario,
 * carriles ni navegación a otra pantalla, así que la anatomía es propia —
 * balón + equipo a gran tamaño, sin columna de horas ni `ChevronRight`.
 */
export default function TrainingSessionHeader({
  fechaEtiqueta,
  equipoNombre,
  pabellonNombre,
  canchaNombre,
  lugarTexto,
  entrenadorEtiqueta,
  estadoBadge,
  cancelada,
  motivoCancelacion,
  subtitulo,
}: TrainingSessionHeaderProps) {
  const lugar = lugarTexto ?? [pabellonNombre, canchaNombre].filter(Boolean).join(' · ')

  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="font-body text-sm text-text-secondary">{fechaEtiqueta}</p>
        <div className="mt-1 flex items-center gap-3">
          <VolleyballIcon size={40} className="shrink-0 text-club" />
          <h1
            className={`font-display text-[32px] font-bold uppercase leading-tight text-ink md:text-[42px] ${
              cancelada ? 'line-through' : ''
            }`}
          >
            {equipoNombre}
          </h1>
        </div>
        {subtitulo && <p className="mt-1 font-body text-sm text-text-secondary">{subtitulo}</p>}
        {lugar && (
          <p className="mt-2 flex items-center gap-1.5 font-body text-sm text-text-secondary">
            <MapPin size={16} strokeWidth={2.5} className="shrink-0 text-ink" aria-hidden="true" />
            {lugar}
          </p>
        )}
        {entrenadorEtiqueta && (
          <p className="mt-1 flex items-center gap-1.5 font-body text-sm text-text-secondary">
            <User size={16} strokeWidth={2.5} className="shrink-0 text-ink" aria-hidden="true" />
            {entrenadorEtiqueta}
          </p>
        )}
        {cancelada && (
          <p className="mt-1 font-body text-sm text-danger">
            Cancelado{motivoCancelacion ? ` — Motivo: ${motivoCancelacion}` : ''}
          </p>
        )}
      </div>
      {estadoBadge && <span className="mt-2 shrink-0">{estadoBadge}</span>}
    </div>
  )
}
