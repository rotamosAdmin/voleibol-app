'use client'

import { useState } from 'react'
import { CalendarDays, ChevronRight, MapPin, TriangleAlert } from 'lucide-react'
import type { ProximoEntrenamientoDeportista } from '@/lib/deportista/obtenerProximoEntrenamientoDeportista'
import { enlaceComoLlegar } from '@/lib/mapas/enlaceComoLlegar'
import StatusBadge from '@/components/ui/StatusBadge'
import DetalleProximoEntrenamientoModal from './DetalleProximoEntrenamientoModal'

type ProximoEntrenamientoCardProps = {
  entrenamiento: ProximoEntrenamientoDeportista
  /** Feature #580: se pasa tal cual al modal de detalle, ver `DetalleProximoEntrenamientoModal`. */
  deportistaId?: string
}

/**
 * Tarjeta "Próximo entrenamiento" del Dashboard del Jugador — componente
 * contractual, ver mockup `docs/mockups/components/proximoEntrenamiento.png`
 * (issue #435, épica #430). Vive en `components/deportista/` (no en
 * `components/ui/`): no es de uso genérico en el resto de la app, mismo
 * criterio que `components/resumen/` (issue #380).
 *
 * Toda la tarjeta abre el detalle (mockup `detalleProximoEntrenamiento.png`)
 * salvo "Cómo llegar" (enlace externo directo) y "No puedo asistir" (abre el
 * mismo detalle con "No puedo ir" preseleccionado, para no duplicar el
 * formulario de motivo/Guardar en dos sitios).
 *
 * `StatusBadge` junto al `ChevronRight` cuando ya existe una respuesta
 * guardada (issue #437): sin esto, "el jugador puede modificar su
 * respuesta" no tenía ningún punto de entrada real en la interfaz, aunque
 * `registrarRespuestaAsistenciaDeportista` (issue #432) ya soportaba el
 * upsert desde el principio.
 */
export default function ProximoEntrenamientoCard({ entrenamiento, deportistaId }: ProximoEntrenamientoCardProps) {
  const [detalleAbierto, setDetalleAbierto] = useState(false)
  const [estadoInicial, setEstadoInicial] = useState<'rechazado' | null>(null)

  const fechaLarga = formatearFechaLarga(entrenamiento.fecha)
  const lugar = [entrenamiento.pabellonNombre, entrenamiento.canchaNombre].filter(Boolean).join(' · ')
  const enlaceMaps = enlaceComoLlegar(entrenamiento.pabellonDireccion, entrenamiento.pabellonNombre)

  function abrirDetalle(estado: 'rechazado' | null = null) {
    setEstadoInicial(estado)
    setDetalleAbierto(true)
  }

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
              <CalendarDays size={20} strokeWidth={1.75} />
            </span>
            <h3 className="truncate font-body text-base font-bold text-ink">Próximo entrenamiento</h3>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {entrenamiento.respuestaActual && (
              <StatusBadge
                label={entrenamiento.respuestaActual.estado === 'confirmado' ? 'Confirmado' : 'No asiste'}
                tono={entrenamiento.respuestaActual.estado === 'confirmado' ? 'exito' : 'error'}
              />
            )}
            <ChevronRight size={20} strokeWidth={1.75} className="mt-2 text-text-secondary" aria-hidden="true" />
          </div>
        </div>

        <p className="mt-3 font-body text-sm font-medium text-ink">
          {fechaLarga} · {entrenamiento.horaInicio} - {entrenamiento.horaFin}
        </p>

        {lugar && (
          <p className="mt-1 flex items-center gap-1.5 font-body text-sm text-text-secondary">
            <MapPin size={16} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
            {lugar}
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
              Cómo llegar
            </a>
          )}
          <button
            type="button"
            onClick={() => abrirDetalle('rechazado')}
            className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-danger/30 bg-danger/5 font-body text-sm font-medium text-danger transition-colors hover:bg-danger/10"
          >
            <TriangleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
            No puedo asistir
          </button>
        </div>
      </div>

      {detalleAbierto && (
        <DetalleProximoEntrenamientoModal
          entrenamiento={entrenamiento}
          estadoInicial={estadoInicial}
          onCerrar={() => setDetalleAbierto(false)}
          deportistaId={deportistaId}
        />
      )}
    </>
  )
}

function formatearFechaLarga(fechaISO: string): string {
  // Mediodía fijo para evitar que el huso horario del navegador haga caer
  // la fecha en el día anterior (mismo criterio que `lunesDeLaSemana` en
  // lib/calendario/construirSemanaCuadrante.ts).
  const fecha = new Date(`${fechaISO}T12:00:00`)
  const texto = fecha.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}
