import { Shield } from 'lucide-react'

type EscudoClubProps = {
  /** `clubes.escudo_url`; `null` si el club no tiene escudo (feature #672). */
  url: string | null
  /** Lado de la imagen en px; el icono de respaldo ocupa algo menos. */
  tamano: number
  /** Texto alternativo; por defecto el del escudo del club (la página de una liga pone el de su logotipo). */
  alt?: string
}

/**
 * Escudo del club dentro del círculo que ya pinta quien lo usa (AppHeader,
 * AuthLayout). Sin escudo, `Shield` en `text-club` — el mismo icono de la
 * pestaña Identidad — en vez de una imagen rota o el escudo de otro club.
 */
export default function EscudoClub({ url, tamano, alt }: EscudoClubProps) {
  if (!url) {
    return <Shield size={Math.round(tamano * 0.6)} strokeWidth={1.75} className="text-club" aria-label={alt ?? 'Club sin escudo'} />
  }
  // eslint-disable-next-line @next/next/no-img-element -- escudo del club (URL de Storage), también en la web pública estática
  return <img src={url} alt={alt ?? 'Escudo del club'} width={tamano} height={tamano} className="object-contain" />
}
