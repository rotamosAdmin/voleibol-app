import type { Metadata } from 'next'
import { Oswald, Inter } from 'next/font/google'
import { obtenerClubActual } from '@/lib/club'
import './globals.css'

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

// El título antes usaba "CV Collado Villalba" (abreviatura solo del title,
// la description ya usaba el nombre completo) — issue #241 unifica ambos al
// nombre completo del club en vez de mantener una segunda abreviatura ad hoc.
export async function generateMetadata(): Promise<Metadata> {
  const club = await obtenerClubActual()
  return {
    title: `Gestión Club · ${club.nombre}`,
    description: `Control de balones, entrenamientos e incidencias del ${club.nombre}`,
  }
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${oswald.variable} ${inter.variable}`}>
      <body className="antialiased">{children}</body>
    </html>
  )
}
