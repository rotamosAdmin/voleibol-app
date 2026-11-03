'use client'

import { useState } from 'react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { useEnvioModal } from '@/components/ui/ModalFormularioGuardado'
import CampoCodigoSegundoFactor from './CampoCodigoSegundoFactor'
import CodigosRecuperacion from './CodigosRecuperacion'

type RespuestaConCodigo = { ok: true; codigos?: string[] } | { ok: false; error: string }

type ModalCodigoSegundoFactorProps = {
  titulo: string
  descripcion: string
  /** Rótulo del botón que envía el código. */
  accion: string
  tono: 'club' | 'peligro'
  enviar: (codigo: string) => Promise<RespuestaConCodigo>
  onCerrar: () => void
}

/**
 * Acción de Mi cuenta que pide un código de la verificación en dos pasos
 * (techdebt #1056): códigos de recuperación nuevos o desactivarla. Si la
 * acción devuelve códigos nuevos, el modal los enseña antes de cerrarse.
 */
export default function ModalCodigoSegundoFactor({ titulo, descripcion, accion, tono, enviar, onCerrar }: ModalCodigoSegundoFactorProps) {
  const [codigo, setCodigo] = useState('')
  const [codigos, setCodigos] = useState<string[] | null>(null)
  const { guardando, error, enviar: enviarModal } = useEnvioModal()

  function alEnviar(evento: React.FormEvent) {
    evento.preventDefault()
    void enviarModal(() => enviar(codigo), {
      alExito: (respuesta) => (respuesta.codigos ? setCodigos(respuesta.codigos) : onCerrar()),
    })
  }

  return (
    <Modal titulo={titulo} onCerrar={() => !guardando && onCerrar()} conCerrar>
      {codigos ? (
        <div className="flex flex-col gap-4">
          <CodigosRecuperacion codigos={codigos} />
          <div className="flex justify-end">
            <PrimaryButton type="button" onClick={onCerrar}>
              Hecho
            </PrimaryButton>
          </div>
        </div>
      ) : (
        <form onSubmit={alEnviar} className="flex flex-col gap-4">
          <p className="text-sm font-body text-ink">{descripcion}</p>
          <CampoCodigoSegundoFactor id="modal-segundo-factor-codigo" valor={codigo} onCambio={setCodigo} admiteRecuperacion />
          {error && (
            <p role="alert" className="text-sm font-body text-danger">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={onCerrar} disabled={guardando}>
              Cancelar
            </SecondaryButton>
            <PrimaryButton type="submit" tono={tono} disabled={guardando}>
              {accion}
            </PrimaryButton>
          </div>
        </form>
      )}
    </Modal>
  )
}
