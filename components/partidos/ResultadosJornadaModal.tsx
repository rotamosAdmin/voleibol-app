'use client'

import { useEffect, useState } from 'react'
import { ListChecks } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import EmptyState from '@/components/ui/EmptyState'
import StatusBadge from '@/components/ui/StatusBadge'
import TextoRecortado from '@/components/ui/TextoRecortado'
import { EscudoEquipo } from '@/components/deportista/ClasificacionCard'
import { esEquipoDescanso } from '@/lib/partidos/descanso'
import {
  partidoFinalizadoConMarcador,
  type PartidoCompeticion,
  type ResultadosJornada,
} from '@/lib/partidos/resultadosCompeticion'
import type { CargarResultadosJornada } from './ProveedorAnalisisRival'

type ResultadosJornadaModalProps = {
  partidoId: string
  cargar: CargarResultadosJornada
  onCerrar: () => void
}

/**
 * Feature #868: cómo han quedado el resto de encuentros de la jornada de un
 * partido jugado, abierto desde «Resultados de la jornada»
 * (`EnlaceResultadosJornada`), encima del detalle. Una fila por partido:
 * escudo y nombre de cada equipo con el marcador en sets entre ambos; el
 * ganador en negrita. Un partido que todavía no se ha disputado sale con
 * «vs», sin hora ni resultado. Sin mockup: la anatomía de los detalles de
 * partido (secciones con separadores de 1 px, tokens del Design System).
 *
 * Feature #870: los nombres se recortan con «…» y se leen enteros en un
 * popover solo si no caben (`TextoRecortado`, como la clasificación); el
 * encuentro contra «DESCANSA» sale como «<equipo> · Descansa».
 */
export default function ResultadosJornadaModal({ partidoId, cargar, onCerrar }: ResultadosJornadaModalProps) {
  const [resultados, setResultados] = useState<ResultadosJornada | null>(null)
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'error'>('cargando')

  useEffect(() => {
    let vigente = true
    cargar(partidoId)
      .then((r) => {
        if (!vigente) return
        setResultados(r)
        setEstado(r ? 'listo' : 'error')
      })
      .catch(() => {
        if (vigente) setEstado('error')
      })
    return () => {
      vigente = false
    }
  }, [cargar, partidoId])

  const titulo = resultados ? `Jornada ${resultados.jornada}` : 'Resultados de la jornada'

  return (
    <Modal titulo={titulo} onCerrar={onCerrar} conCerrar ancho="md">
      <p className="font-body text-sm text-text-secondary">Resto de encuentros de la competición.</p>

      <div className="mt-3">
        {estado === 'cargando' && <p className="font-body text-sm text-text-secondary">Cargando resultados…</p>}
        {estado === 'error' && <p className="font-body text-sm text-danger">No se han podido cargar los resultados de la jornada.</p>}
        {resultados &&
          (resultados.partidos.length === 0 ? (
            <EmptyState
              compacta
              icono={<ListChecks size={32} strokeWidth={1.75} className="text-club" />}
              titulo="Sin más partidos"
              descripcion="No hay más encuentros de esta jornada en la competición."
            />
          ) : (
            <ul className="flex flex-col">
              {resultados.partidos.map((p) => (
                <FilaResultado key={p.id} partido={p} proveedorCode={resultados.proveedorCode} />
              ))}
            </ul>
          ))}
      </div>
    </Modal>
  )
}

function FilaResultado({ partido, proveedorCode }: { partido: PartidoCompeticion; proveedorCode: string | null }) {
  const descansaLocal = esEquipoDescanso(partido.local.nombre)
  if (descansaLocal || esEquipoDescanso(partido.visitante.nombre)) {
    const equipo = descansaLocal ? partido.visitante : partido.local
    return (
      <li className="flex items-center gap-2 border-b border-line py-3 last:border-b-0">
        <EscudoEquipo clubIdExterno={equipo.clubIdExterno} proveedorCode={proveedorCode} grande />
        <TextoRecortado texto={equipo.nombre} className="block min-w-0 font-body text-sm font-medium text-ink" />
        <span className="shrink-0 font-body text-xs font-medium text-text-secondary">· Descansa</span>
      </li>
    )
  }
  const jugado = partidoFinalizadoConMarcador(partido)
  const ganaLocal = jugado && partido.setsLocal! > partido.setsVisitante!
  const ganaVisitante = jugado && partido.setsVisitante! > partido.setsLocal!
  const parciales = jugado && partido.detalleSets?.length ? partido.detalleSets.map((s) => `${s.local}-${s.visitante}`).join(' / ') : null

  return (
    <li className="border-b border-line py-3 last:border-b-0">
      <div className="flex items-center gap-2">
        <span className="flex min-w-0 flex-1 items-center justify-end gap-2">
          <TextoRecortado
            texto={partido.local.nombre}
            className={`block min-w-0 text-right font-body text-sm ${ganaLocal ? 'font-bold text-ink' : 'font-medium text-text-secondary'}`}
          />
          <EscudoEquipo clubIdExterno={partido.local.clubIdExterno} proveedorCode={proveedorCode} grande />
        </span>
        <span className="w-14 shrink-0 text-center">
          {jugado ? (
            <span className="whitespace-nowrap font-display text-lg font-bold text-ink">
              {partido.setsLocal} - {partido.setsVisitante}
            </span>
          ) : (
            <span className="font-body text-xs font-medium text-text-secondary">vs</span>
          )}
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <EscudoEquipo clubIdExterno={partido.visitante.clubIdExterno} proveedorCode={proveedorCode} grande />
          <TextoRecortado
            texto={partido.visitante.nombre}
            className={`block min-w-0 font-body text-sm ${ganaVisitante ? 'font-bold text-ink' : 'font-medium text-text-secondary'}`}
          />
        </span>
      </div>
      {parciales && <p className="mt-1 text-center font-body text-xs text-text-secondary">{parciales}</p>}
      {!jugado && partido.estado === 'aplazado' && (
        <div className="mt-1 flex justify-center">
          <StatusBadge label="Aplazado" tono="advertencia" />
        </div>
      )}
    </li>
  )
}
