'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Modal from '@/components/ui/Modal'
import SecondaryButton from '@/components/ui/SecondaryButton'
import PrimaryButton from '@/components/ui/PrimaryButton'
import { cerrarTemporada } from './actions'

/**
 * Cierre de temporada (issue #361, "histórico inmutable") — mismo patrón de
 * confirmación explícita que `BotonCancelarCuadrante`, pero sin motivo (no
 * hay nada que registrar) y con un aviso más largo: a diferencia de cancelar
 * un entrenamiento, esto no tiene acción de "deshacer" en la interfaz.
 * Desde la feature #749 lo abre la opción "Cerrar temporada" (`Lock`, nunca
 * `Trash2`: no es un borrado) del menú `⋮` de Temporadas.
 */
export default function ModalCerrarTemporada({
  temporadaId,
  temporadaNombre,
  onCerrar,
}: {
  temporadaId: string
  temporadaNombre: string
  onCerrar: () => void
}) {
  const [procesando, setProcesando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  async function confirmar() {
    setProcesando(true)
    setError(null)

    const resultado = await cerrarTemporada(temporadaId)

    setProcesando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    onCerrar()
    router.refresh()
  }

  return (
    <Modal titulo="Cerrar temporada" onCerrar={() => !procesando && onCerrar()} conCerrar>
      <div className="flex flex-col gap-3">
        <p className="text-sm font-body text-text-secondary">
          Vas a cerrar <strong className="text-ink">{temporadaNombre}</strong>. A partir de ahora quedará en
          solo lectura: no se podrán crear ni editar sus equipos, horarios, partidos ni competiciones, y sus
          competiciones dejarán de sincronizarse. Esta acción no se puede deshacer desde aquí.
        </p>
        {error && <p className="text-sm font-body text-danger">{error}</p>}
        <div className="flex justify-end gap-2">
          <SecondaryButton type="button" onClick={onCerrar} disabled={procesando}>
            Volver
          </SecondaryButton>
          <PrimaryButton type="button" tono="peligro" onClick={confirmar} disabled={procesando}>
            {procesando ? 'Cerrando…' : 'Cerrar temporada'}
          </PrimaryButton>
        </div>
      </div>
    </Modal>
  )
}
