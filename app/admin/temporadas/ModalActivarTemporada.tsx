'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Modal from '@/components/ui/Modal'
import FormField from '@/components/ui/FormField'
import SecondaryButton from '@/components/ui/SecondaryButton'
import PrimaryButton from '@/components/ui/PrimaryButton'
import { formatoFechaSolo, type TemporadaResumen } from '@/lib/temporadas/datosTemporada'
import { activarTemporada } from './actions'

/**
 * Activar temporada (feature #749): desde el menú `⋮` (una sola candidata,
 * la temporada que se está consultando) o desde el estado vacío de
 * Temporadas sin temporada activa (todas las no cerradas, a elegir).
 * `activarTemporada` desactiva la anterior en la misma transacción.
 */
export default function ModalActivarTemporada({
  candidatas,
  onCerrar,
  onActivada,
}: {
  candidatas: TemporadaResumen[]
  onCerrar: () => void
  /** Por defecto, `router.refresh()`; el estado vacío navega a la recién activada. */
  onActivada?: (id: string) => void
}) {
  const router = useRouter()
  const [elegidaId, setElegidaId] = useState(candidatas[0]?.id ?? '')
  const [procesando, setProcesando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const elegida = candidatas.find((t) => t.id === elegidaId)

  async function confirmar() {
    if (!elegida) return
    setProcesando(true)
    setError(null)

    const resultado = await activarTemporada(elegida.id)

    setProcesando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    onCerrar()
    if (onActivada) onActivada(elegida.id)
    else router.refresh()
  }

  return (
    <Modal titulo="Activar temporada" onCerrar={() => !procesando && onCerrar()} conCerrar>
      <div className="flex flex-col gap-3">
        {candidatas.length > 1 && (
          <FormField label="Temporada" htmlFor="activar-temporada">
            <select
              id="activar-temporada"
              value={elegidaId}
              onChange={(e) => setElegidaId(e.target.value)}
              className="h-11 rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none"
            >
              {candidatas.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nombre} · {formatoFechaSolo(t.fecha_inicio)} – {formatoFechaSolo(t.fecha_fin)}
                </option>
              ))}
            </select>
          </FormField>
        )}
        <p className="text-sm font-body text-text-secondary">
          {elegida && candidatas.length === 1 ? (
            <>
              <strong className="text-ink">{elegida.nombre}</strong> pasará a ser la temporada activa.{' '}
            </>
          ) : (
            'La temporada elegida pasará a ser la activa. '
          )}
          Los equipos que se creen a partir de ahora irán a ella; los ya creados no cambian.
        </p>
        {error && <p className="text-sm font-body text-danger">{error}</p>}
        <div className="flex justify-end gap-2">
          <SecondaryButton type="button" onClick={onCerrar} disabled={procesando}>
            Volver
          </SecondaryButton>
          <PrimaryButton type="button" onClick={confirmar} disabled={procesando || !elegida}>
            {procesando ? 'Activando…' : 'Activar temporada'}
          </PrimaryButton>
        </div>
      </div>
    </Modal>
  )
}
