import AppHeader from '@/components/ui/AppHeader'
import { obtenerClubActual } from '@/lib/club'
import PaginaNoEncontrada from './PaginaNoEncontrada'

/**
 * 404 global (issue #310) — Next.js la usa para cualquier ruta que no
 * coincida con ningún segmento (y para cualquier notFound() explícito que no
 * tenga un not-found.tsx más específico por debajo). Reutiliza AppHeader
 * (look&feel institucional) en vez de diseñar una cabecera propia; el resto
 * vive en PaginaNoEncontrada (cliente), que además dispara el registro de la
 * alerta.
 */
export default async function NoEncontrada() {
  const club = await obtenerClubActual()

  return (
    <div className="min-h-screen bg-marfil">
      <AppHeader nombreClub={club.nombre} />
      <div className="mx-auto flex max-w-lg items-center justify-center px-4 py-16">
        <PaginaNoEncontrada />
      </div>
    </div>
  )
}
