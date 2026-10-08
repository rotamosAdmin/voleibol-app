'use client'

import { useState } from 'react'
import { Copy } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import type { ResultadoContrasenaTemporal } from './actions'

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
  const [copiada, setCopiada] = useState(false)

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

  async function copiar() {
    if (!contrasena) return
    try {
      await navigator.clipboard.writeText(contrasena)
      setCopiada(true)
    } catch {
      // Sin permiso de portapapeles: la contraseña sigue a la vista para copiarla a mano.
    }
  }

  function cerrar() {
    if (contrasena) onGenerada?.()
    onCerrar()
  }

  return (
    <Modal titulo="Contraseña temporal" onCerrar={cerrar}>
      {contrasena ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm font-body text-text-secondary">
            Contraseña temporal de <span className="font-medium text-ink">{nombre}</span>. Hazla llegar por otro medio: al
            entrar tendrá que elegir una propia.
          </p>
          <p
            className="select-all rounded-lg border border-line bg-marfil px-3 py-2 text-center font-body text-lg tracking-wider text-ink"
            data-testid="contrasena-temporal"
          >
            {contrasena}
          </p>
          <p className="text-xs font-body text-text-secondary">No se volverá a mostrar.</p>
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={copiar} className="inline-flex items-center gap-1.5">
              <Copy size={16} aria-hidden="true" />
              {copiada ? 'Copiada' : 'Copiar'}
            </SecondaryButton>
            <PrimaryButton type="button" onClick={cerrar}>
              Cerrar
            </PrimaryButton>
          </div>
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
