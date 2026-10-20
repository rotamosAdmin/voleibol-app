import logoRotamos from '@/public/rotamos/Rotamos_logo_pie.png'

/** Contacto de Rotamos del pie de la web pública. */
export const EMAIL_ROTAMOS = 'rotamos.sin.falta@gmail.com'

// Importado (no `/rotamos/...`): la web pública no publica `public/` (ver
// scripts/web-publica/empaquetar.mjs), así el logo viaja en `_next/static`.
// Next lo da como `StaticImageData`; Vitest, como la ruta en texto.
const SRC_LOGO = typeof logoRotamos === 'string' ? logoRotamos : logoRotamos.src

/**
 * Logo de Rotamos (feature #743): última línea del pie de la web pública,
 * bajo "Actualizado el …" (`public/rotamos/Rotamos_logo_pie.png`, versión
 * reducida del logo original), con enlace de correo a Rotamos. Solo el logo,
 * sin "Powered by" (decisión de la usuaria).
 */
export default function PoweredByRotamos() {
  return (
    <a href={`mailto:${EMAIL_ROTAMOS}`} title={`Rotamos · ${EMAIL_ROTAMOS}`} className="flex items-center">
      {/* eslint-disable-next-line @next/next/no-img-element -- web pública estática (output: "export"), sin optimizador de next/image */}
      <img src={SRC_LOGO} alt="Rotamos" width={50} height={40} className="h-10 w-auto" />
    </a>
  )
}
