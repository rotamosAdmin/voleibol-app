import { Suspense } from 'react'
import FormularioIncidencia from './FormularioIncidencia'

export default function PaginaNuevaIncidencia() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center py-16 text-sm text-gray-400">Cargando…</div>}>
      <FormularioIncidencia />
    </Suspense>
  )
}
