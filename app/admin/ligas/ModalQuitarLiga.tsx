'use client'

import { useState } from 'react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import type { ResultadoEdicionLiga } from './ligasComun'

/**
 * Confirmación de quitar un participante o un pabellón de una edición de liga
 * (feature #829). Quitar solo lo saca de la liga: el equipo o el pabellón del
 * club no se tocan. Si el servidor lo rechaza (p. ej. un participante con
 * partidos), el motivo se muestra aquí.
 */
export default function ModalQuitarLiga({
  titulo,
  pregunta,
  quitar,
  onQuitado,
  onCerrar,
  accion = 'Quitar',
  mensajeHecho = 'Quitado de la liga.',
}: {
  titulo: string
  pregunta: string
  quitar: () => Promise<ResultadoEdicionLiga>
  onQuitado: (mensaje: string) => void
  onCerrar: () => void
  /** Verbo del botón (feature #851: «Borrar» para clubs, partidos y ligas). */
  accion?: string
  mensajeHecho?: string
}) {
  const [procesando, setProcesando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function confirmar() {
    if (procesando) return
    setProcesando(true)
    setError(null)
    try {
      const resultado = await quitar()
      if (resultado.ok) {
        onQuitado(mensajeHecho)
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
    <Modal titulo={titulo} onCerrar={() => !procesando && onCerrar()} conCerrar>
      <div className="flex flex-col gap-4">
        <p className="font-body text-sm text-ink">{pregunta}</p>
        {error && (
          <p role="alert" className="font-body text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <SecondaryButton type="button" onClick={onCerrar} disabled={procesando}>
            Cancelar
          </SecondaryButton>
          <PrimaryButton type="button" tono="peligro" onClick={confirmar} disabled={procesando}>
            {procesando ? `${accion.replace(/r$/, 'ndo')}…` : accion}
          </PrimaryButton>
        </div>
      </div>
    </Modal>
  )
}
