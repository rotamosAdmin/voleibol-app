'use client'

import { useEffect, useState } from 'react'
import { History } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import EmptyState from '@/components/ui/EmptyState'
import SetDelActa from '@/components/ligas/SetDelActa'
import { setsDeCronologia, type CronologiaPartido } from '@/lib/marcador/cronologia'
import type { CargarCronologia } from './ProveedorMarcador'

type ModalCronologiaPartidoProps = { partidoId: string; cargar: CargarCronologia; onCerrar: () => void }

/**
 * Cómo fue un partido anotado en el marcador en directo (feature #1110, sin
 * mockup): los equipos, los sets ganados y cada set con sus puntos, sus
 * tiempos muertos y sus horas, con la presentación del acta de liga
 * (`SetDelActa`). Avisa si no se anotó entero o si el resultado es otro.
 */
export default function ModalCronologiaPartido({ partidoId, cargar, onCerrar }: ModalCronologiaPartidoProps) {
  const [cronologia, setCronologia] = useState<CronologiaPartido | null>(null)
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'error'>('cargando')

  useEffect(() => {
    let vigente = true
    cargar(partidoId)
      .then((c) => {
        if (!vigente) return
        setCronologia(c)
        setEstado(c ? 'listo' : 'error')
      })
      .catch(() => {
        if (vigente) setEstado('error')
      })
    return () => {
      vigente = false
    }
  }, [cargar, partidoId])

  return (
    <Modal titulo="Cronología del partido" onCerrar={onCerrar} conCerrar ancho="md">
      {estado === 'cargando' && <p className="font-body text-sm text-text-secondary">Cargando la cronología…</p>}
      {estado === 'error' && <p className="font-body text-sm text-danger">No se ha podido cargar la cronología.</p>}
      {cronologia && <ContenidoCronologia cronologia={cronologia} />}
    </Modal>
  )
}

function ContenidoCronologia({ cronologia }: { cronologia: CronologiaPartido }) {
  const { localNombre, visitanteNombre, setsLocal, setsVisitante, inicio } = cronologia
  const sets = setsDeCronologia(cronologia)
  const notas = [
    'Anotado en el marcador en directo.',
    inicio && `Se empezó a anotar en el set ${inicio.set}, con ${inicio.local}-${inicio.visitante}.`,
    !cronologia.terminado && 'No se terminó de anotar.',
    cronologia.otroResultado && 'Se anotó con otro resultado: el que vale es el del partido.',
  ].filter((nota) => typeof nota === 'string')

  return (
    <div className="flex flex-col gap-3">
      <p className="font-body text-sm font-semibold text-ink">
        {localNombre} - {visitanteNombre}
        {setsLocal !== null && setsVisitante !== null && (
          <span className="ml-2 whitespace-nowrap font-display text-lg font-bold">
            {setsLocal} - {setsVisitante}
          </span>
        )}
      </p>
      <p className="font-body text-xs text-text-secondary">{notas.join(' ')}</p>
      {sets.length === 0 ? (
        <EmptyState
          compacta
          sinMarco
          icono={<History size={32} strokeWidth={1.75} className="text-club" />}
          titulo="Sin puntos"
          descripcion="No se llegó a anotar ningún punto."
        />
      ) : (
        <ul>
          {sets.map((set, i) => (
            <SetDelActa key={i} indice={i} set={set} localNombre={localNombre} visitanteNombre={visitanteNombre} />
          ))}
        </ul>
      )}
    </div>
  )
}
