'use client'

import { useState } from 'react'
import Modal from '@/components/ui/Modal'
import type { ResultadoPabellones } from './pabellonesComun'

type Props = {
  titulo: string
  alConfirmar: (motivo: string, fechaFin: string | null) => Promise<ResultadoPabellones>
  onExito: () => void
  onCerrar: () => void
}

// Modal reutilizado (issue #203): el motivo + la fecha de fin opcional no
// caben inline en una tarjeta de cancha tan estrecha (FilaCancha, w-56).
export default function FormularioCierre({ titulo, alConfirmar, onExito, onCerrar }: Props) {
  const [motivo, setMotivo] = useState('')
  const [fechaFin, setFechaFin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [procesando, setProcesando] = useState(false)

  async function confirmar() {
    if (!motivo.trim()) {
      setError('Indica el motivo del cierre.')
      return
    }
    setProcesando(true)
    setError(null)

    const resultado = await alConfirmar(motivo.trim(), fechaFin || null)

    setProcesando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    onExito()
  }

  return (
    <Modal titulo={titulo} onCerrar={onCerrar} conCerrar>
      <div className="space-y-3">
        <div>
          <label className="block text-xs font-medium text-text-secondary mb-1">Motivo del cierre</label>
          <textarea
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            autoFocus
            rows={3}
            placeholder="Ej. obras planificadas, techo caído…"
            className="w-full border border-line rounded-md px-2 py-1.5 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-text-secondary mb-1">
            Fecha de fin (opcional — déjalo vacío si el cierre es indefinido)
          </label>
          <input
            type="date"
            value={fechaFin}
            onChange={(e) => setFechaFin(e.target.value)}
            className="w-full border border-line rounded-md px-2 py-1.5 text-sm"
          />
        </div>

        {error && <p className="text-xs text-danger">{error}</p>}

        <div className="flex gap-2 justify-end pt-1">
          <button onClick={onCerrar} className="text-xs text-text-secondary px-2">
            Cancelar
          </button>
          <button
            onClick={confirmar}
            disabled={procesando}
            className="text-xs bg-danger text-white rounded-md px-3 py-1.5 hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {procesando ? 'Guardando…' : 'Marcar no disponible'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
