'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Undo2 } from 'lucide-react'
import { MOTIVOS_DESHACER_CANCELACION } from '@/lib/motivosDeshacerCancelacion'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { deshacerCancelacionCuadrante } from './actions'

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

export default function BotonDeshacerCuadrante({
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

    const resultado = await deshacerCancelacionCuadrante(objetivo, motivo, contexto, objetivoPareja)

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
        aria-label="Deshacer"
        title="Deshacer"
        className={className ?? 'shrink-0 text-club hover:opacity-80'}
      >
        <Undo2 size={16} aria-hidden="true" />
      </button>

      {mostrarModal && (
        <Modal titulo="Deshacer cancelación" onCerrar={cerrar} conCerrar>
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
              {MOTIVOS_DESHACER_CANCELACION.map((m) => (
                <option key={m.valor} value={m.valor}>{m.etiqueta}</option>
              ))}
            </select>
            {error && <p className="text-sm font-body text-danger">{error}</p>}
            <div className="flex justify-end gap-2">
              <SecondaryButton type="button" onClick={cerrar}>
                Volver
              </SecondaryButton>
              <PrimaryButton type="button" onClick={confirmar} disabled={!motivo || procesando}>
                {procesando ? '…' : 'OK'}
              </PrimaryButton>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
