import type { Metadata } from 'next'
import { FICHERO_FAVICON_WEB_PUBLICA, FICHERO_ICONO_APPLE_WEB_PUBLICA } from '@/lib/webPublica/formato'

/**
 * Favicon de la web pública de un club (feature #810): el escudo de Ajustes
 * › Identidad, como en la app (feature #672). La estructura no conoce los
 * datos, así que enlaza siempre los ficheros que deja el script de datos en
 * la carpeta del club (`/<slug>/favicon.png`); sin escudo no existen y el
 * navegador muestra su icono genérico.
 */
export async function generateMetadata({ params }: { params: Promise<{ club: string }> }): Promise<Metadata> {
  const { club } = await params
  return {
    icons: {
      icon: `/${club}/${FICHERO_FAVICON_WEB_PUBLICA}`,
      apple: `/${club}/${FICHERO_ICONO_APPLE_WEB_PUBLICA}`,
    },
  }
}

export default function LayoutClubWebPublica({ children }: { children: React.ReactNode }) {
  return children
}
