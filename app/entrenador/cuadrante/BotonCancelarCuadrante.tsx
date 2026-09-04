'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { crearClienteSupabase } from '@/lib/supabaseClient'
import { MOTIVOS_CANCELACION } from '@/lib/motivosCancelacion'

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
  objetivo, contexto, className,
}: { objetivo: Objetivo; contexto: ContextoEmail; className?: string }) {
  const [mostrarSelector, setMostrarSelector] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [procesando, setProcesando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()
  const supabase = crearClienteSupabase()

  async function confirmar() {
    if (!motivo) return
    setProcesando(true)
    setError(null)

    const { data: incidenciasResueltas, error } =
      objetivo.modo === 'sesion'
        ? await supabase.rpc('cancelar_entrenamiento', { p_sesion_id: objetivo.sesionId, p_motivo: motivo })
        : await supabase.rpc('cancelar_ocurrencia_horario', {
            p_horario_id: objetivo.horarioId,
            p_fecha: objetivo.fecha,
            p_motivo: motivo,
          })

    setProcesando(false)

    if (error) {
      setError('No se ha podido cancelar: ' + error.message)
      return
    }

    // Si al cancelar se ha resuelto algún conflicto de horario, avisa al
    // gestor de material de que ya no hace falta que se preocupe por ello
    // (solo aplica al modo 'sesion' — cancelar_ocurrencia_horario no
    // devuelve incidencias porque una ocurrencia futura sin materializar no
    // puede tener ninguna abierta todavía).
    for (const fila of incidenciasResueltas ?? []) {
      fetch('/api/notificar-conflicto-resuelto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ incidenciaId: fila.incidencia_id }),
      }).catch(() => {})
    }

    // Avisa al resto de entrenadores de que ha quedado libre un hueco de
    // cancha — puramente informativo, quien quiera aprovecharlo tiene que
    // crear su propio entrenamiento puntual a mano (ver issue #4).
    fetch('/api/notificar-hueco-liberado', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...contexto, motivo }),
    }).catch(() => {})

    setMostrarSelector(false)
    router.refresh()
  }

  if (!mostrarSelector) {
    return (
      <button
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setMostrarSelector(true) }}
        className={className ?? 'text-xs text-[var(--rojo)] hover:underline shrink-0'}
      >
        Cancelar
      </button>
    )
  }

  return (
    <div className="flex flex-col items-end gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
      <div className="flex gap-1">
        <select
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          className="flex-1 min-w-0 border border-gray-300 rounded-lg px-2 py-1 text-xs bg-white"
        >
          <option value="">Motivo…</option>
          {MOTIVOS_CANCELACION.map((m) => (
            <option key={m.valor} value={m.valor}>{m.etiqueta}</option>
          ))}
        </select>
        <button
          onClick={confirmar}
          disabled={!motivo || procesando}
          className="text-xs bg-[var(--rojo)] text-white rounded-lg px-2 py-1 hover:opacity-90 disabled:opacity-50"
        >
          {procesando ? '…' : 'OK'}
        </button>
      </div>
      <button onClick={() => { setMostrarSelector(false); setMotivo('') }} className="text-[10px] text-gray-500 hover:underline">
        Volver
      </button>
      {error && <p className="text-[10px] text-[var(--rojo)] max-w-[10rem] text-right">{error}</p>}
    </div>
  )
}
