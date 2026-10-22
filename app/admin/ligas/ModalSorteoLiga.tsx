'use client'

import { useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { fijarSorteoLiga } from './jornadasLigaActions'

type Empatado = { participanteId: string; nombre: string }

const BOTON_ORDEN = 'rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-ink disabled:opacity-40 disabled:hover:bg-transparent'

/**
 * Sorteo de un empate de la clasificación (feature #832): el organizador
 * ordena a mano los equipos que siguen empatados tras todos los criterios
 * (de primero a último). Se guarda y se aplica mientras persista ese mismo
 * empate; el servidor comprueba que el empate sigue siendo el mismo.
 */
export default function ModalSorteoLiga({
  edicionId,
  posicion,
  empatados,
  onGuardado,
  onCerrar,
}: {
  edicionId: string
  /** Posición que ocupan los empatados. */
  posicion: number
  empatados: Empatado[]
  onGuardado: (mensaje: string) => void
  onCerrar: () => void
}) {
  const [orden, setOrden] = useState(empatados)
  const [procesando, setProcesando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function mover(indice: number, hacia: -1 | 1) {
    setOrden((actual) => {
      const copia = [...actual]
      ;[copia[indice], copia[indice + hacia]] = [copia[indice + hacia], copia[indice]]
      return copia
    })
  }

  async function guardar() {
    if (procesando) return
    setProcesando(true)
    setError(null)
    try {
      const resultado = await fijarSorteoLiga(
        edicionId,
        orden.map((e) => e.participanteId)
      )
      if (resultado.ok) {
        onGuardado('Sorteo guardado.')
        return
      }
      setError(resultado.error)
    } catch {
      setError('No se han podido guardar los cambios. Comprueba la conexión e inténtalo de nuevo.')
    } finally {
      setProcesando(false)
    }
  }

  return (
    <Modal titulo="Fijar sorteo" onCerrar={() => !procesando && onCerrar()} conCerrar>
      <div className="flex flex-col gap-4">
        <p className="font-body text-sm text-text-secondary">
          Estos equipos siguen empatados en la posición {posicion} tras todos los criterios. Ordénalos como haya salido el sorteo; se aplica mientras el empate sea
          el mismo.
        </p>
        <ol className="flex flex-col gap-2">
          {orden.map((equipo, i) => (
            <li key={equipo.participanteId} className="flex items-center gap-3 rounded-lg border border-line px-3 py-1.5">
              <span className="w-6 font-display text-lg font-bold text-club">{posicion + i}</span>
              <span className="min-w-0 flex-1 truncate font-body text-sm text-ink">{equipo.nombre}</span>
              <button type="button" onClick={() => mover(i, -1)} disabled={i === 0 || procesando} className={BOTON_ORDEN} aria-label={`Subir ${equipo.nombre}`}>
                <ChevronUp size={16} />
              </button>
              <button
                type="button"
                onClick={() => mover(i, 1)}
                disabled={i === orden.length - 1 || procesando}
                className={BOTON_ORDEN}
                aria-label={`Bajar ${equipo.nombre}`}
              >
                <ChevronDown size={16} />
              </button>
            </li>
          ))}
        </ol>
        {error && (
          <p role="alert" className="font-body text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <SecondaryButton type="button" onClick={onCerrar} disabled={procesando}>
            Cancelar
          </SecondaryButton>
          <PrimaryButton type="button" onClick={guardar} disabled={procesando}>
            {procesando ? 'Guardando…' : 'Guardar sorteo'}
          </PrimaryButton>
        </div>
      </div>
    </Modal>
  )
}
