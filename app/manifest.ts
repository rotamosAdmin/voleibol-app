import type { MetadataRoute } from 'next'
import { obtenerClubYPaleta } from '@/lib/club'
import { LADO_ICONO_MANIFIESTO, LADO_ICONO_MANIFIESTO_PEQUENO } from '@/lib/iconoClub'
import { versionIconoClub } from '@/lib/imagenesClub'
import { NOMBRE_PRODUCTO } from '@/lib/producto'

// Feature #1015: lee el club de la base (como el layout) y `next build` no
// tiene base. Sin esto el manifiesto se cachearía con el club de la primera
// petición, o del build.
export const dynamic = 'force-dynamic'

/**
 * Manifiesto de la aplicación instalable: cada club tiene el suyo (nombre,
 * escudo y colores de Ajustes › Identidad y › Apariencia). Pública
 * (`/manifest.webmanifest` en `RUTAS_PUBLICAS` de proxy.ts). Sin escudo no
 * hay iconos y el navegador no ofrece instalarla, igual que no hay favicon.
 * Sin service worker: no hay modo sin conexión.
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const { club, nombreApp, paleta } = await obtenerClubYPaleta()
  const version = club.escudoUrl ? versionIconoClub(club.escudoUrl) : null
  const lados = [LADO_ICONO_MANIFIESTO_PEQUENO, LADO_ICONO_MANIFIESTO]

  return {
    id: '/',
    name: club.nombre,
    short_name: nombreApp,
    description: `Equipos, entrenamientos, partidos e incidencias del ${club.nombre}, con ${NOMBRE_PRODUCTO}`,
    lang: 'es',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    theme_color: paleta.primario,
    background_color: paleta.fondo,
    icons: version
      ? lados.map((lado) => ({
          src: `/api/club/icono?tam=${lado}&v=${version}`,
          sizes: `${lado}x${lado}`,
          type: 'image/png',
          purpose: 'any' as const,
        }))
      : [],
  }
}
