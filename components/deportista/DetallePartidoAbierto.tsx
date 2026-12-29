'use client'

import { ReactNode } from 'react'
import { Clock, Hash, MapPin } from 'lucide-react'
import { partidoJugado } from '@/lib/partidos/resultadoProvisional'
import type { PartidoCalendarioDeportista } from '@/lib/deportista/obtenerCalendarioPartidosDeportista'
import { textoLugarPartido } from '@/lib/partidos/lugarPartido'
import { TEXTO_FECHA_POR_CONFIRMAR } from '@/lib/partidos/fechaPorConfirmar'
import { horaEnZona } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'
import DetalleProximoPartidoModal from './DetalleProximoPartidoModal'
import DetallePartidoJugadoModal from './DetallePartidoJugadoModal'

export const ESTADOS_NO_PROXIMOS = ['cancelado', 'finalizado']

export function esPartidoFuturo(partido: PartidoCalendarioDeportista): boolean {
  return !partidoJugado(partido) && !ESTADOS_NO_PROXIMOS.includes(partido.estado) && new Date(partido.fechaHora).getTime() >= Date.now()
}

/**
 * El detalle del partido que se abre desde una fila de `CalendarioPartidosCard`
 * o de `DetalleCalendarioPartidosModal`: `DetalleProximoPartidoModal` (con
 * asistencia) si es futuro, o `DetallePartidoJugadoModal` de solo lectura si ya
 * se jugó. Las props de asistencia solo afectan al futuro.
 */
export default function DetallePartidoAbierto({
  partido,
  onCerrar,
  sinAsistencia,
  deportistaId,
  pieDetalleProximo,
}: {
  partido: PartidoCalendarioDeportista
  onCerrar: () => void
  /** Issue #532: el detalle de un partido futuro se abre sin «¿Asistirás?» (vista Entrenador). */
  sinAsistencia?: boolean
  /** Feature #580: se pasa tal cual a `DetalleProximoPartidoModal`. */
  deportistaId?: string
  /** Feature #546: contenido extra del detalle de un partido futuro abierto `sinAsistencia` (la convocatoria). */
  pieDetalleProximo?: (partido: PartidoCalendarioDeportista) => ReactNode
}) {
  return esPartidoFuturo(partido) ? (
    <DetalleProximoPartidoModal
      partido={partido}
      onCerrar={onCerrar}
      sinAsistencia={sinAsistencia}
      deportistaId={deportistaId}
      pie={pieDetalleProximo?.(partido)}
    />
  ) : (
    <DetallePartidoJugadoModal partido={partido} onCerrar={onCerrar} />
  )
}

/** Hora (o «por confirmar»), instalación y jornada de un partido por jugar: la línea de detalle de sus filas. */
export function LineaHoraLugarJornada({ partido }: { partido: PartidoCalendarioDeportista }) {
  const zona = useZonaClub()
  const instalacion = textoLugarPartido(partido)

  return (
    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-body text-xs text-text-secondary">
      <span className="flex items-center gap-1">
        <Clock size={14} strokeWidth={2.5} aria-hidden="true" />
        {partido.fechaPorConfirmar ? TEXTO_FECHA_POR_CONFIRMAR : horaEnZona(new Date(partido.fechaHora), zona)}
      </span>
      {instalacion && (
        <span className="flex items-center gap-1 truncate">
          <MapPin size={14} strokeWidth={2.5} className="shrink-0" aria-hidden="true" />
          {instalacion}
        </span>
      )}
      {partido.jornada && (
        <span className="flex items-center gap-1">
          <Hash size={14} strokeWidth={2.5} aria-hidden="true" />
          Jornada {partido.jornada}
        </span>
      )}
    </p>
  )
}
