'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Trash2 } from 'lucide-react'
import { MOTIVOS_CANCELACION } from '@/lib/motivosCancelacion'
import Modal from '@/components/ui/Modal'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { cancelarCuadrante } from './actions'

type Objetivo =
  | { modo: 'sesion'; sesionId: string }
  | { modo: 'ocurrencia'; horarioId: string; fecha: string }

type ContextoEmail = {
  equipoNombre: string
  pabellonNombre: string | null
  canchaNombre: string | null
  fechaHora: string
  duracionMinutos: number | null
}

export default function BotonCancelarCuadrante({
  objetivo, objetivoPareja, contexto, className,
}: { objetivo: Objetivo; objetivoPareja?: Objetivo | null; contexto: ContextoEmail; className?: string }) {
  const [mostrarModal, setMostrarModal] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [procesando, setProcesando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  function cerrar() {
    setMostrarModal(false)
    setMotivo('')
    setError(null)
  }

  async function confirmar() {
    if (!motivo) return
    setProcesando(true)
    setError(null)

    const resultado = await cancelarCuadrante(objetivo, motivo, contexto, objetivoPareja)

    setProcesando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    setMostrarModal(false)
    router.refresh()
  }

  return (
    <>
      <button
        type="button"
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setMostrarModal(true) }}
        aria-label="Cancelar"
        title="Cancelar"
        className={className ?? 'shrink-0 text-danger hover:opacity-80'}
      >
        <Trash2 size={16} aria-hidden="true" />
      </button>

      {mostrarModal && (
        <Modal titulo="Cancelar entrenamiento" onCerrar={cerrar} conCerrar>
          <div className="flex flex-col gap-3">
            <p className="text-sm font-body text-text-secondary">
              {contexto.equipoNombre}
              {contexto.pabellonNombre && ` · ${contexto.pabellonNombre}`}
              {contexto.canchaNombre && ` · ${contexto.canchaNombre}`}
            </p>
            <select
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body text-ink"
            >
              <option value="">Motivo…</option>
              {MOTIVOS_CANCELACION.map((m) => (
                <option key={m.valor} value={m.valor}>{m.etiqueta}</option>
              ))}
            </select>
            {error && <p className="text-sm font-body text-danger">{error}</p>}
            <div className="flex justify-end gap-2">
              <SecondaryButton type="button" onClick={cerrar}>
                Volver
              </SecondaryButton>
              <button
                type="button"
                onClick={confirmar}
                disabled={!motivo || procesando}
                className="h-11 rounded-lg bg-danger px-4 font-medium font-body text-white transition-colors hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {procesando ? '…' : 'OK'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
