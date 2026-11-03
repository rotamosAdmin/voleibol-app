'use client'

import FormField from '@/components/ui/FormField'
import { CampoTexto } from '@/components/ui/Campo'

type CampoCodigoSegundoFactorProps = {
  id: string
  valor: string
  onCambio: (valor: string) => void
  /** También un código de recuperación (letras y guion), no solo las 6 cifras de la app. */
  admiteRecuperacion?: boolean
}

/**
 * Campo del código de la verificación en dos pasos (techdebt #1056): el
 * segundo paso del login, el alta y las acciones de Mi cuenta que lo piden.
 * `one-time-code` deja que el móvil proponga el código.
 */
export default function CampoCodigoSegundoFactor({ id, valor, onCambio, admiteRecuperacion = false }: CampoCodigoSegundoFactorProps) {
  return (
    <FormField
      label="Código"
      htmlFor={id}
      helper={admiteRecuperacion ? '¿No tienes el móvil? Escribe uno de tus códigos de recuperación.' : undefined}
    >
      <CampoTexto
        id={id}
        required
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
        autoComplete="one-time-code"
        inputMode={admiteRecuperacion ? 'text' : 'numeric'}
        maxLength={admiteRecuperacion ? 16 : 7}
        placeholder="123 456"
        className="tracking-widest"
      />
    </FormField>
  )
}
