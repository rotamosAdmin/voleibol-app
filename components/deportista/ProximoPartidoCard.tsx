'use client'

import { useState } from 'react'
import { CalendarDays, ChevronRight, Hash, MapPin, TriangleAlert, Trophy } from 'lucide-react'
import type { ProximoPartidoDeportista } from '@/lib/deportista/obtenerProximoPartidoDeportista'
import StatusBadge from '@/components/ui/StatusBadge'
import DetalleProximoPartidoModal from './DetalleProximoPartidoModal'
import { enlaceMapsPartido, textoLugarPartido } from '@/lib/partidos/lugarPartido'
import { TEXTO_FECHA_POR_CONFIRMAR } from '@/lib/partidos/fechaPorConfirmar'
import { textoEnfrentamiento } from '@/lib/partidos/posicionEquipo'
import { horaEnZona, fechaLarga } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'

type ProximoPartidoCardProps = {
  partido: ProximoPartidoDeportista
  /** Feature #580: se pasa tal cual al modal de detalle, ver `DetalleProximoEntrenamientoModal`. */
  deportistaId?: string
  /** Feature #1072: en la fila común de Familia, el hijo al que corresponde (bajo el título). */
  deportistaNombre?: string
}

/**
 * Tarjeta "Próximo partido" del Dashboard del Jugador — componente
 * contractual, ver mockup `docs/mockups/components/proximoPartido.png` (issue
 * #436, épica #430). Vive en `components/deportista/` (no en
 * `components/ui/`), mismo criterio que `ProximoEntrenamientoCard` (issue
 * #435).
 *
 * Toda la tarjeta abre el detalle (mockup `detalleProximoPartido.png`) salvo
 * "Google Maps" (enlace externo directo — en casa usa la dirección del
 * pabellón propio, fuera usa `partido.direccion` si se conoce, issue #438;
 * sin ella no hay botón, solo el `lugar` en texto libre) y "Avisar ausencia",
 * que abre el mismo modal con "No puedo ir" preseleccionado — mismo patrón
 * que "No puedo asistir" de `ProximoEntrenamientoCard` (issue #435).
 *
 * Issue #437 (decisión explícita del usuario, se aparta a propósito del
 * mockup `detalleProximoPartido.png`, que solo mostraba "Avisar ausencia"):
 * el modal ahora sí tiene el mismo toggle confirmado/rechazado que el de
 * entrenamiento, y esta tarjeta muestra `StatusBadge` cuando ya existe una
 * respuesta guardada — antes el modal de partido no tenía forma de
 * confirmar en positivo ni de ver/modificar una respuesta previa. Issue
 * #488 (sin mockup propio): con `jornada` conocida, una línea más bajo el
 * lugar (icono `Hash`).
 *
 * Feature #546 (sin mockup): con convocatoria generada, `StatusBadge` "En
 * convocatoria" (verde) o "Fuera de convocatoria" (rojo) a la derecha de
 * "Equipo vs Rival" — en la cabecera, junto al de la respuesta, no cabía y
 * truncaba el título; fuera, "Avisar ausencia" se deshabilita (el detalle sigue
 * abriéndose, con la asistencia deshabilitada).
 */
export default function ProximoPartidoCard({ partido, deportistaId, deportistaNombre }: ProximoPartidoCardProps) {
  const zona = useZonaClub()
  const [detalleAbierto, setDetalleAbierto] = useState(false)
  const [estadoInicial, setEstadoInicial] = useState<'rechazado' | null>(null)

  function abrirDetalle(estado: 'rechazado' | null = null) {
    setEstadoInicial(estado)
    setDetalleAbierto(true)
  }

  const enlaceMaps = enlaceMapsPartido(partido)
  const lugar = textoLugarPartido(partido)

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        onClick={() => abrirDetalle()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            abrirDetalle()
          }
        }}
        className="cursor-pointer rounded-lg border border-line bg-surface p-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-club/10 text-club" aria-hidden="true">
              <Trophy size={20} strokeWidth={1.75} />
            </span>
            <div className="min-w-0">
              <h3 className="truncate font-body text-base font-bold text-ink">Próximo partido</h3>
              {deportistaNombre && <p className="truncate font-body text-sm font-medium text-club">{deportistaNombre}</p>}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {partido.respuestaActual && (
              <StatusBadge
                label={partido.respuestaActual.estado === 'confirmado' ? 'Confirmado' : 'No asiste'}
                tono={partido.respuestaActual.estado === 'confirmado' ? 'exito' : 'error'}
              />
            )}
            <ChevronRight size={20} strokeWidth={1.75} className="mt-2 text-text-secondary" aria-hidden="true" />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="font-body text-sm font-bold text-ink">
            {textoEnfrentamiento(partido)}
          </p>
          {partido.convocatoria && (
            <StatusBadge
              label={partido.convocatoria === 'en_convocatoria' ? 'En convocatoria' : 'Fuera de convocatoria'}
              tono={partido.convocatoria === 'en_convocatoria' ? 'exito' : 'error'}
            />
          )}
        </div>

        <p className="mt-2 flex items-center gap-1.5 font-body text-sm text-text-secondary">
          <CalendarDays size={16} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
          {fechaLarga(partido.fechaHora, zona, { conAnio: false })} · {partido.fechaPorConfirmar ? TEXTO_FECHA_POR_CONFIRMAR : horaEnZona(partido.fechaHora, zona)}
        </p>

        {lugar && (
          <p className="mt-1 flex items-center gap-1.5 font-body text-sm text-text-secondary">
            <MapPin size={16} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
            {lugar}
          </p>
        )}

        {partido.jornada && (
          <p className="mt-1 flex items-center gap-1.5 font-body text-sm text-text-secondary">
            <Hash size={16} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
            Jornada {partido.jornada}
          </p>
        )}

        <div className="mt-4 flex gap-2" onClick={(e) => e.stopPropagation()}>
          {enlaceMaps && (
            <a
              href={enlaceMaps}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-club/30 bg-club/5 font-body text-sm font-medium text-club transition-colors hover:bg-club/10"
            >
              <MapPin size={16} strokeWidth={1.75} aria-hidden="true" />
              Google Maps
            </a>
          )}
          <button
            type="button"
            onClick={() => abrirDetalle('rechazado')}
            disabled={partido.convocatoria === 'fuera_convocatoria'}
            className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-danger/30 bg-danger/5 font-body text-sm font-medium text-danger transition-colors hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <TriangleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
            Avisar ausencia
          </button>
        </div>
      </div>

      {detalleAbierto && (
        <DetalleProximoPartidoModal
          partido={partido}
          estadoInicial={estadoInicial}
          onCerrar={() => setDetalleAbierto(false)}
          deportistaId={deportistaId}
        />
      )}
    </>
  )
}
