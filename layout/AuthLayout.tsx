import { ReactNode } from 'react'
import { partirNombreClub } from '@/lib/partirNombreClub'
import EnlacePrivacidad from '@/components/ui/EnlacePrivacidad'

type AuthLayoutProps = {
  nombreClub: string
  titulo?: string
  subtitulo?: string
  children: ReactNode
}

/**
 * Shell compartido por las 4 pantallas pre-login — ver docs/DESIGN.md §17 y
 * la issue #202 (Fase 4.1 de la épica #72): panel fotográfico con overlay
 * verde oscuro + panel de formulario. No es `AppLayout` (ese es solo para
 * pantallas autenticadas con `AppHeader`/navegación).
 *
 * El fondo del panel foto usa `background-image` (no `<img>`) sobre
 * `bg-club`: si `/login-hero.png` todavía no existe en `public/`, se ve el
 * verde institucional sólido en vez de un icono de imagen rota.
 *
 * El enlace a la política de privacidad (feature #577) va aquí y no en
 * cada pantalla: el deber de información (art. 13 RGPD) es anterior a tener
 * cuenta, así que debe estar en las 4.
 */
export default function AuthLayout({ nombreClub, titulo, subtitulo, children }: AuthLayoutProps) {
  const { generico, propio } = partirNombreClub(nombreClub)
  return (
    <div className="min-h-screen flex">
      <div
        className="hidden md:flex md:w-1/2 relative flex-col items-center justify-center bg-club bg-cover bg-center"
        style={{ backgroundImage: "url('/login-hero.png')" }}
      >
        <div className="absolute inset-0 bg-club/70" />
        <div className="relative flex flex-col items-center gap-3 text-white">
          <span className="w-20 h-20 rounded-full bg-white flex items-center justify-center overflow-hidden">
            <img src="/escudo.png" alt="Escudo del club" width={68} height={68} className="object-contain" />
          </span>
          {generico && <p className="font-display uppercase text-xs tracking-[0.15em] text-white/80">{generico}</p>}
          <h1 className="font-display uppercase text-2xl font-bold tracking-wide">{propio}</h1>
        </div>
      </div>

      <div className="flex w-full md:w-1/2 flex-col items-center justify-center gap-8 bg-marfil px-4 py-12">
        <div className="flex flex-col items-center gap-2 md:hidden">
          <span className="w-16 h-16 rounded-full bg-white border border-line flex items-center justify-center overflow-hidden">
            <img src="/escudo.png" alt="Escudo del club" width={54} height={54} className="object-contain" />
          </span>
          {generico && <p className="font-display uppercase text-xs tracking-[0.15em] text-club/70">{generico}</p>}
          <h1 className="font-display uppercase text-lg font-bold tracking-wide text-club">{propio}</h1>
        </div>

        <div className="w-full max-w-sm flex flex-col gap-6">
          {(titulo || subtitulo) && (
            <div className="flex flex-col gap-1">
              {titulo && (
                <h2 className="font-display uppercase text-[24px] font-bold text-ink">{titulo}</h2>
              )}
              {subtitulo && <p className="text-sm font-body text-text-secondary">{subtitulo}</p>}
            </div>
          )}
          {children}
        </div>

        <EnlacePrivacidad />
      </div>
    </div>
  )
}
