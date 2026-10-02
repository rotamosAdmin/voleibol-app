import Link from 'next/link'

/**
 * Enlace discreto a la política de privacidad (feature #577) — pie de las
 * pantallas previas al login (`AuthLayout`) y de Deportista/Familia (prop
 * `pie` de `AppLayout`), que no tienen sidebar ni pantalla "Más" donde
 * ponerlo. Admin y Entrenador lo llevan como una entrada más de su menú.
 */
export default function EnlacePrivacidad() {
  return (
    <Link href="/privacidad" className="font-body text-xs text-text-secondary hover:text-club hover:underline">
      Política de privacidad
    </Link>
  )
}
