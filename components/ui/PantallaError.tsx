'use client'

import { useEffect } from 'react'
import { TriangleAlert } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'

type PantallaErrorProps = {
  error: Error & { digest?: string }
  /** El `retry` del límite de error de Next: vuelve a pedir y pintar la pantalla. */
  onReintentar: () => void
}

/**
 * Contenido de todos los `error.tsx` (techdebt #900): `EmptyState` con
 * `TriangleAlert` y «Reintentar». Cada `error.tsx` de área lo pinta dentro de
 * su layout, así la navegación sigue disponible.
 */
export default function PantallaError({ error, onReintentar }: PantallaErrorProps) {
  useEffect(() => {
    // `digest` enlaza con el registro del servidor; el mensaje llega ya sin detalles.
    console.error(error)
  }, [error])

  return (
    <div className="mx-auto max-w-xl px-4 py-8 md:py-12" role="alert">
      <EmptyState
        icono={<TriangleAlert size={48} className="text-danger" />}
        titulo="No se ha podido cargar esta pantalla"
        descripcion="Puede ser un fallo puntual de la conexión. Inténtalo de nuevo en unos instantes."
        primario={{ label: 'Reintentar', onClick: onReintentar }}
      />
    </div>
  )
}
