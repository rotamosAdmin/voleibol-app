import { Compass } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'

/** 404 de la web pública (feature #728): GitHub Pages sirve `404.html` para cualquier ruta que no existe. */
export default function NoEncontradaWebPublica() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-marfil p-4">
      <div className="w-full max-w-md rounded-lg border border-line bg-surface p-6">
        <EmptyState
          icono={<Compass size={48} className="text-club" aria-hidden="true" />}
          titulo="Página no encontrada"
          descripcion="Revisa el enlace que te han compartido."
        />
      </div>
    </main>
  )
}
