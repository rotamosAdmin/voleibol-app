'use client'

import { useState } from 'react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import ContrasenaTemporalGenerada from './ContrasenaTemporalGenerada'
import type { ResultadoContrasenaTemporal } from './cuentaPersonaActions'

type ModalContrasenaTemporalProps = {
  nombre: string
  generar: () => Promise<ResultadoContrasenaTemporal>
  onCerrar: () => void
  /** Tras generarla, al cerrar (p. ej. refrescar la bandeja de Operaciones). */
  onGenerada?: () => void
}

/**
 * Contraseña temporal de una cuenta sin email (feature #646), en dos pasos:
 * confirmar — la contraseña actual deja de valer en cuanto se genera — y
 * mostrarla una sola vez, con botón de copiar, para que el admin se la haga
 * llegar por otro medio. Compartido por la llave de Admin › Personas
 * (`BotonRestablecerContrasena`) y el detalle de la solicitud en Operaciones.
 */
export default function ModalContrasenaTemporal({ nombre, generar, onCerrar, onGenerada }: ModalContrasenaTemporalProps) {
  const [generando, setGenerando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [contrasena, setContrasena] = useState<string | null>(null)

  async function confirmar() {
    setGenerando(true)
    setError(null)
    const resultado = await generar()
    setGenerando(false)
    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    setContrasena(resultado.contrasena)
  }

  function cerrar() {
    if (contrasena) onGenerada?.()
    onCerrar()
  }

  return (
    <Modal titulo="Contraseña temporal" onCerrar={() => !generando && cerrar()} conCerrar>
      {contrasena ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm font-body text-text-secondary">
            Contraseña temporal de <span className="font-medium text-ink">{nombre}</span>. Hazla llegar por otro medio: al
            entrar tendrá que elegir una propia.
          </p>
          <ContrasenaTemporalGenerada contrasena={contrasena}>
            <PrimaryButton type="button" onClick={cerrar}>
              Cerrar
            </PrimaryButton>
          </ContrasenaTemporalGenerada>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-sm font-body text-text-secondary">
            La cuenta de <span className="font-medium text-ink">{nombre}</span> no tiene ningún email al que enviar el
            enlace. Se generará una contraseña temporal y la actual dejará de funcionar.
          </p>
          {error && <p className="text-sm font-body text-danger">{error}</p>}
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={cerrar} disabled={generando}>
              Cancelar
            </SecondaryButton>
            <PrimaryButton type="button" onClick={confirmar} disabled={generando}>
              {generando ? 'Generando…' : 'Generar contraseña'}
            </PrimaryButton>
          </div>
        </div>
      )}
    </Modal>
  )
}
