'use client'

import { useEffect, useState } from 'react'
import Modal from '@/components/ui/Modal'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { formatoFecha } from '@/lib/formatoFecha'
import { reasignarOperacion, obtenerHistorialOperacion, type HistorialResponsableOperacion } from './actions'
import { AREAS, type OperacionRow, type ResponsableDisponible } from './OperacionesExplorer'

const SIN_RESPONSABLE = ''

type ModalReasignarOperacionProps = {
  operacion: OperacionRow
  responsablesDisponibles: ResponsableDisponible[]
  onCerrar: () => void
  onGuardado: () => void
}

/**
 * Reasignación de responsable/área (issue #333) con su historial
 * (`historial_operaciones_responsable`, issue #331) — la única vía de
 * escritura de esa tabla, sin función SQL propia todavía (ver actions.ts).
 */
export default function ModalReasignarOperacion({ operacion, responsablesDisponibles, onCerrar, onGuardado }: ModalReasignarOperacionProps) {
  const [area, setArea] = useState(operacion.areaResponsable)
  const [responsableId, setResponsableId] = useState(operacion.responsableId ?? SIN_RESPONSABLE)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [historial, setHistorial] = useState<HistorialResponsableOperacion[] | null>(null)

  useEffect(() => {
    obtenerHistorialOperacion(operacion.id).then(setHistorial)
  }, [operacion.id])

  async function guardar() {
    setGuardando(true)
    setError(null)
    const resultado = await reasignarOperacion(operacion.id, area, responsableId || null)
    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    onGuardado()
  }

  return (
    <Modal titulo="Reasignar operación" onCerrar={onCerrar}>
      <div className="flex flex-col gap-4">
        <p className="text-sm font-body text-text-secondary">{operacion.descripcion || operacion.contexto}</p>

        <FormField label="Área responsable" htmlFor="area-operacion">
          <select
            id="area-operacion"
            value={area}
            onChange={(e) => setArea(e.target.value)}
            className="h-11 rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none"
          >
            {AREAS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </FormField>

        <FormField label="Responsable" htmlFor="responsable-operacion">
          <select
            id="responsable-operacion"
            value={responsableId}
            onChange={(e) => setResponsableId(e.target.value)}
            className="h-11 rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none"
          >
            <option value={SIN_RESPONSABLE}>Sin asignar</option>
            {responsablesDisponibles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nombre}
              </option>
            ))}
          </select>
        </FormField>

        {error && <p className="text-sm font-body text-danger">{error}</p>}

        <div className="flex justify-end gap-2">
          <SecondaryButton type="button" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </SecondaryButton>
          <PrimaryButton type="button" onClick={guardar} disabled={guardando}>
            Guardar
          </PrimaryButton>
        </div>

        <div className="border-t border-line pt-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-secondary">Historial de reasignaciones</p>
          {historial === null && <p className="text-xs text-text-secondary">Cargando…</p>}
          {historial?.length === 0 && <p className="text-xs text-text-secondary">Sin reasignaciones previas.</p>}
          {historial && historial.length > 0 && (
            <ul className="flex flex-col gap-2">
              {historial.map((h) => (
                <li key={h.id} className="text-xs text-text-secondary">
                  <p>
                    {h.areaAnterior ?? '—'} → <span className="font-medium text-ink">{h.areaNueva ?? '—'}</span>
                    {' · '}
                    {h.responsableAnteriorNombre ?? 'Sin asignar'} → <span className="font-medium text-ink">{h.responsableNuevoNombre ?? 'Sin asignar'}</span>
                  </p>
                  <p>
                    Por {h.cambiadoPorNombre ?? '—'} · {formatoFecha(h.fechaHora)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  )
}
