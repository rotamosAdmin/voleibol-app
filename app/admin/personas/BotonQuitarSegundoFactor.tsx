'use client'

import { useState } from 'react'
import { ShieldOff } from 'lucide-react'
import ModalConfirmacion from '@/components/ui/ModalConfirmacion'
import { quitarSegundoFactorPersona } from './cuentaPersonaActions'

type BotonQuitarSegundoFactorProps = {
  personaId: string
  nombre: string
  /** Mismo aspecto que la llave de `BotonRestablecerContrasena`, a cuyo lado va. */
  className: string
}

/**
 * «Quitar verificación en dos pasos» (techdebt #1056) de una cuenta que la
 * tiene activa, al lado de «Restablecer contraseña»: para quien ha perdido
 * el móvil y sus códigos de recuperación. Lo pinta `BotonRestablecerContrasena`.
 */
export default function BotonQuitarSegundoFactor({ personaId, nombre, className }: BotonQuitarSegundoFactorProps) {
  const [modalAbierto, setModalAbierto] = useState(false)
  const titulo = 'Quitar verificación en dos pasos'

  async function quitar() {
    const resultado = await quitarSegundoFactorPersona(personaId)
    if (!resultado.ok) return { error: resultado.error }
    setModalAbierto(false)
  }

  return (
    <>
      <button type="button" onClick={() => setModalAbierto(true)} className={className} aria-label={titulo} title={titulo}>
        <ShieldOff size={16} />
      </button>
      {modalAbierto && (
        <ModalConfirmacion
          titulo={titulo}
          mensaje={`${nombre} podrá entrar solo con su contraseña. Si su rol la tiene obligatoria, tendrá que configurarla de nuevo al entrar.\n\nHazlo solo si has comprobado que es quien lo pide: quien tuviera su contraseña podría entrar sin el código.`}
          accion="Quitar"
          onConfirmar={quitar}
          onCerrar={() => setModalAbierto(false)}
        />
      )}
    </>
  )
}
