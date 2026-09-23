'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { MOTIVOS_DESHACER_CANCELACION } from '@/lib/motivosDeshacerCancelacion'
import { deshacerCancelacionCuadrante } from '@/app/entrenador/cuadrante/actions'

type ContextoEmail = {
  equipoNombre: string
  pabellonNombre: string | null
  canchaNombre: string | null
  fechaHora: string
  duracionMinutos: number | null
}

export default function BotonDeshacerCancelacion({
  sesionId, contexto, className,
}: { sesionId: string; contexto: ContextoEmail; className?: string }) {
  const [mostrarSelector, setMostrarSelector] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [procesando, setProcesando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  async function confirmar() {
    if (!motivo) return
    setProcesando(true)
    setError(null)

    const resultado = await deshacerCancelacionCuadrante({ modo: 'sesion', sesionId }, motivo, contexto)

    setProcesando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    setMostrarSelector(false)
    router.refresh()
  }

  if (!mostrarSelector) {
    return (
      <div onClick={(e) => e.stopPropagation()}>
        <button
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); setMostrarSelector(true) }}
          className={className ?? 'text-xs text-club hover:underline'}
        >
          Deshacer cancelación
        </button>
      </div>
    )
  }

  return (
    <div className="flex flex-col items-start gap-1" onClick={(e) => e.stopPropagation()}>
      <p className="text-xs text-text-secondary">¿Por qué se deshace la cancelación?</p>
      <div className="flex gap-1">
        <select
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          className="flex-1 min-w-0 border border-gray-300 rounded-lg px-2 py-1 text-xs bg-white"
        >
          <option value="">Motivo…</option>
          {MOTIVOS_DESHACER_CANCELACION.map((m) => (
            <option key={m.valor} value={m.valor}>{m.etiqueta}</option>
          ))}
        </select>
        <button
          onClick={confirmar}
          disabled={!motivo || procesando}
          className="text-xs bg-club text-white rounded-lg px-2 py-1 hover:bg-club/90 disabled:opacity-50"
        >
          {procesando ? '…' : 'OK'}
        </button>
      </div>
      <button onClick={() => { setMostrarSelector(false); setMotivo('') }} className="text-[10px] text-text-secondary hover:underline">
        Volver
      </button>
      {error && <p className="text-[10px] text-danger mt-0.5">{error}</p>}
    </div>
  )
}
