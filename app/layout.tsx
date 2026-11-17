import type { Metadata } from 'next'
import { Oswald, Inter } from 'next/font/google'
import { obtenerClubActual, obtenerNombreAppClub, obtenerPaletaClub } from '@/lib/club'
import { cssPaleta } from '@/lib/paletaClub'
import { versionIconoClub } from '@/lib/imagenesClub'
import { NOMBRE_PRODUCTO } from '@/lib/producto'
import ProveedorZonaClub from '@/components/ProveedorZonaClub'
import ProveedorEscudoClub from '@/components/ProveedorEscudoClub'
import './globals.css'

// Techdebt #902: el layout lee el club de la base (paleta, zona horaria,
// metadata) y toda la app depende de la sesión, así que ninguna ruta es
// estática. Sin esto, `next build` intenta prerenderizar y necesita base.
export const dynamic = 'force-dynamic'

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
// Feature #733: el club primero y el nombre de la aplicación detrás (antes
// "Gestión Club · {club}").
export async function generateMetadata(): Promise<Metadata> {
  const [club, nombreApp] = await Promise.all([obtenerClubActual(), obtenerNombreAppClub()])
  return {
    title: `${club.nombre} · ${NOMBRE_PRODUCTO}`,
    description: `Equipos, entrenamientos, partidos e incidencias del ${club.nombre}, con ${NOMBRE_PRODUCTO}`,
    // Feature #672: el favicon sale del escudo de Ajustes › Identidad (antes,
    // app/favicon.ico e app/icon.png fijos). Sin escudo, ningún icono.
    icons: club.escudoUrl
      ? {
          icon: `/api/club/icono?tam=32&v=${versionIconoClub(club.escudoUrl)}`,
          apple: `/api/club/icono?tam=180&v=${versionIconoClub(club.escudoUrl)}`,
        }
      : undefined,
    // Feature #1015: ya añadida a la pantalla de inicio de iOS, abre a pantalla
    // completa. Android lo toma de app/manifest.ts. El
    // nombre es el de Ajustes › Identidad › «Nombre de la aplicación» (#1020).
    appleWebApp: { capable: true, title: nombreApp, statusBarStyle: 'default' },
  }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Feature #673: la paleta de Ajustes › Apariencia redefine los tokens de
  // @theme para toda la app (login incluido), ya en el HTML del servidor —
  // sin parpadeo con los colores por defecto al cargar.
  const [{ paleta, personalizada }, club] = await Promise.all([obtenerPaletaClub(), obtenerClubActual()])
  return (
    <html lang="es" className={`${oswald.variable} ${inter.variable}`}>
      {personalizada && (
        <head>
          <style id="paleta-club" dangerouslySetInnerHTML={{ __html: cssPaleta(paleta) }} />
        </head>
      )}
      <body className="antialiased">
        <ProveedorZonaClub zona={club.zonaHoraria}>
          <ProveedorEscudoClub url={club.escudoUrl}>{children}</ProveedorEscudoClub>
        </ProveedorZonaClub>
      </body>
    </html>
  )
}
