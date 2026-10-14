'use client'

import { Lock } from 'lucide-react'
import SecondaryButton from '@/components/ui/SecondaryButton'
import type { CuentaPropia } from '@/lib/cuentaPropia'
import type { EstadoCuentaPropia } from './useCuentaPropia'

type CambiarContrasenaCuentaProps = {
  cuenta: CuentaPropia
  estado: EstadoCuentaPropia
  className?: string
}

/**
 * "Cambiar contraseña" de la cuenta propia (features #675 y #723): envía el
 * enlace de recuperación. Solo si la cuenta tiene contraseña local — con
 * solo Google no se pinta —, y deshabilitado con el motivo si no tiene
 * ningún correo al que enviarlo.
 */
export default function CambiarContrasenaCuenta({ cuenta, estado, className = '' }: CambiarContrasenaCuentaProps) {
  if (!cuenta.tieneContrasena) return null
  const { enviandoEnlace, enlaceContrasena, pedirEnlaceContrasena } = estado
  return (
    <div className={`flex flex-col items-start gap-2 ${className}`}>
      <h3 className="text-sm font-semibold font-body text-ink">Cambiar contraseña</h3>
      <p className="text-sm font-body text-text-secondary">Te enviaremos un enlace a tu correo para que crees una contraseña nueva.</p>
      <SecondaryButton
        type="button"
        onClick={pedirEnlaceContrasena}
        disabled={enviandoEnlace || !cuenta.tieneEmailRecuperacion}
        className="mt-2 inline-flex items-center gap-2 text-sm"
      >
        <Lock size={16} aria-hidden="true" />
        {enviandoEnlace ? 'Enviando…' : 'Cambiar contraseña'}
      </SecondaryButton>
      {!cuenta.tieneEmailRecuperacion && (
        <p className="text-sm font-body text-text-secondary">Añade un correo a tu cuenta para poder recibir el enlace.</p>
      )}
      {enlaceContrasena && (
        <p role={enlaceContrasena.ok ? 'status' : 'alert'} className={`text-sm font-body ${enlaceContrasena.ok ? 'text-success' : 'text-danger'}`}>
          {enlaceContrasena.texto}
        </p>
      )}
    </div>
  )
}
