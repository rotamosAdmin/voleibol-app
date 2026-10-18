'use client'

import BotonPrivacidad from '@/components/ui/BotonPrivacidad'

/**
 * Enlace discreto a la política de privacidad (feature #577) — pie de las
 * pantallas previas al login (`AuthLayout`) y de Deportista/Familia (prop
 * `pie` de `AppLayout`), que no tienen sidebar ni pantalla "Más" donde
 * ponerlo. Admin y Entrenador lo llevan como una entrada más de su menú.
 * Desde la feature #863 abre la política en una modal, no en otra página.
 */
export default function EnlacePrivacidad() {
  return (
    <BotonPrivacidad className="font-body text-xs text-text-secondary hover:text-club hover:underline">
      Política de privacidad
    </BotonPrivacidad>
  )
}
