import type { Metadata, Viewport } from 'next'
import { Oswald, Inter } from 'next/font/google'
import './globals.css'

// Web pública de partidos (feature #728): exportación estática aparte de la
// app (`npm run build:web-publica`, `pageExtensions: ['publica.tsx']` en
// next.config.ts), sin servidor ni base de datos. Mismas fuentes que
// app/layout.tsx; los colores del club llegan con `datos.json`
// (WebPublicaClub).

const oswald = Oswald({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-oswald',
  display: 'swap',
})

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Partidos',
  // No indexada (decisión de la usuaria): la conoce quien tiene el enlace.
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
}

export default function LayoutWebPublica({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${oswald.variable} ${inter.variable}`}>
      <body className="antialiased">{children}</body>
    </html>
  )
}
