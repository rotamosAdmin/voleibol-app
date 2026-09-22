'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Lock } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { cerrarTemporada } from '../actions'

/**
 * Cierre de temporada (issue #361, "histórico inmutable") — mismo patrón de
 * confirmación explícita que `BotonCancelarCuadrante`, pero sin motivo (no
 * hay nada que registrar) y con un aviso más largo: a diferencia de cancelar
 * un entrenamiento, esto no tiene acción de "deshacer" en la interfaz.
 * Icono `Lock` (nunca `Trash2`, docs/DESIGN.md — no es un borrado).
 */
export default function CerrarTemporada({ temporadaId, temporadaNombre }: { temporadaId: string; temporadaNombre: string }) {
  const [mostrarModal, setMostrarModal] = useState(false)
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

    setMostrarModal(false)
    router.refresh()
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setMostrarModal(true)}
        className="flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 font-body text-sm text-text-secondary hover:bg-marfil"
      >
        <Lock size={16} aria-hidden="true" />
        Cerrar temporada
      </button>

      {mostrarModal && (
        <Modal titulo="Cerrar temporada" onCerrar={() => setMostrarModal(false)}>
          <div className="flex flex-col gap-3">
            <p className="text-sm font-body text-text-secondary">
              Vas a cerrar <strong className="text-ink">{temporadaNombre}</strong>. A partir de ahora quedará en
              solo lectura: no se podrán crear ni editar sus equipos, horarios, partidos ni competiciones, y sus
              competiciones dejarán de sincronizarse. Esta acción no se puede deshacer desde aquí.
            </p>
            {error && <p className="text-sm font-body text-danger">{error}</p>}
            <div className="flex justify-end gap-2">
              <SecondaryButton type="button" onClick={() => setMostrarModal(false)} disabled={procesando}>
                Volver
              </SecondaryButton>
              <button
                type="button"
                onClick={confirmar}
                disabled={procesando}
                className="h-11 rounded-lg bg-danger px-4 font-medium font-body text-white transition-colors hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {procesando ? 'Cerrando…' : 'Cerrar temporada'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
