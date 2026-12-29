'use client'

import { useState } from 'react'
import { CalendarDays, ChevronRight, MapPin } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import StatusBadge from '@/components/ui/StatusBadge'
import DetalleProximoEntrenamientoModal from '@/components/deportista/DetalleProximoEntrenamientoModal'
import DetalleProximoPartidoModal from '@/components/deportista/DetalleProximoPartidoModal'
import AccionesMarcador from '@/components/partidos/AccionesMarcador'
import type { ActividadHoyFamilia } from '@/lib/familia/obtenerHoyFamilia'
import { textoEnfrentamiento } from '@/lib/partidos/posicionEquipo'
import { textoLugarPartido } from '@/lib/partidos/lugarPartido'

type HoyFamiliaCardProps = {
  actividades: ActividadHoyFamilia[]
}

/**
 * «Hoy» de la vista Familia (feature #1072, sin mockup propio): las
 * actividades del día de todos los deportistas de la familia, ordenadas por
 * hora y con el nombre de cada uno. Misma cabecera que las tarjetas de
 * «Próximo entrenamiento»/«Próximo partido» con las que comparte fila.
 *
 * Pulsar una actividad abre el mismo modal de detalle que esas tarjetas,
 * respondiendo por su deportista. Una cancelada no se oculta ni se abre:
 * atenuada y con «Cancelado» en `text-danger`, como en «Su semana».
 *
 * Feature #1109: debajo de un partido, «Anotar»/«Seguir en directo».
 */
export default function HoyFamiliaCard({ actividades }: HoyFamiliaCardProps) {
  const [abierta, setAbierta] = useState<ActividadHoyFamilia | null>(null)

  if (actividades.length === 0) {
    return (
      <EmptyState
        compacta
        icono={<CalendarDays size={32} className="text-club" aria-hidden="true" />}
        titulo="No hay actividades hoy"
        descripcion="Nadie de la familia entrena ni juega hoy."
      />
    )
  }

  return (
    <>
      <div className="rounded-lg border border-line bg-surface p-4">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-club/10 text-club" aria-hidden="true">
            <CalendarDays size={20} strokeWidth={1.75} />
          </span>
          <h3 className="truncate font-body text-base font-bold text-ink">Hoy</h3>
        </div>

        <ul className="mt-3 divide-y divide-line">
          {actividades.map((actividad) => (
            <li key={actividad.clave}>
              <FilaActividad actividad={actividad} onAbrir={() => setAbierta(actividad)} />
              {actividad.tipo === 'partido' && !actividad.cancelado && <AccionesMarcador partido={actividad.partido} className="pb-3" />}
            </li>
          ))}
        </ul>
      </div>

      {abierta?.tipo === 'entrenamiento' && (
        <DetalleProximoEntrenamientoModal
          entrenamiento={abierta.entrenamiento}
          deportistaId={abierta.deportistaId}
          onCerrar={() => setAbierta(null)}
        />
      )}
      {abierta?.tipo === 'partido' && (
        <DetalleProximoPartidoModal
          partido={abierta.partido}
          deportistaId={abierta.deportistaId}
          onCerrar={() => setAbierta(null)}
        />
      )}
    </>
  )
}

function FilaActividad({ actividad, onAbrir }: { actividad: ActividadHoyFamilia; onAbrir: () => void }) {
  const titulo = actividad.tipo === 'entrenamiento' ? 'Entrenamiento' : 'Partido'
  const lugar =
    actividad.tipo === 'entrenamiento'
      ? [actividad.entrenamiento.pabellonNombre, actividad.entrenamiento.canchaNombre].filter(Boolean).join(' · ')
      : textoLugarPartido(actividad.partido)
  const equipo = actividad.tipo === 'entrenamiento' ? actividad.entrenamiento.equipoNombre : textoEnfrentamiento(actividad.partido)
  const respuesta = actividad.tipo === 'entrenamiento' ? actividad.entrenamiento.respuestaActual : actividad.partido.respuestaActual

  const contenido = (
    <>
      <span className="w-12 shrink-0 font-body text-sm font-bold text-ink">{actividad.hora}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-body text-sm font-medium text-club">{actividad.deportistaNombre}</span>
        <span className="block truncate font-body text-sm text-ink">{titulo}</span>
        <span className="block truncate font-body text-xs text-text-secondary">{equipo}</span>
        {lugar && (
          <span className="mt-0.5 flex items-center gap-1 truncate font-body text-xs text-text-secondary">
            <MapPin size={14} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
            {lugar}
          </span>
        )}
      </span>
    </>
  )

  if (actividad.cancelado) {
    return (
      <div className="flex items-start gap-3 py-3 opacity-60">
        {contenido}
        <span className="shrink-0 font-body text-xs font-semibold uppercase text-danger">Cancelado</span>
      </div>
    )
  }

  return (
    <button type="button" onClick={onAbrir} className="flex w-full items-start gap-3 py-3 text-left">
      {contenido}
      <span className="flex shrink-0 items-center gap-2">
        {respuesta && (
          <StatusBadge
            label={respuesta.estado === 'confirmado' ? 'Confirmado' : 'No asiste'}
            tono={respuesta.estado === 'confirmado' ? 'exito' : 'error'}
          />
        )}
        <ChevronRight size={20} strokeWidth={1.75} className="text-text-secondary" aria-hidden="true" />
      </span>
    </button>
  )
}
