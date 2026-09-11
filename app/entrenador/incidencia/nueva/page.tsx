import { Suspense } from 'react'
import FormularioIncidencia from './FormularioIncidencia'

export default function PaginaNuevaIncidencia() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center py-16 font-body text-sm text-text-secondary">Cargando…</div>}>
      <FormularioIncidencia />
    </Suspense>
  )
}
