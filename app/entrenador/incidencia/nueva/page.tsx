import { Suspense } from 'react'
import FormularioIncidencia from './FormularioIncidencia'
import { exigirPermiso } from '@/lib/auth/permisos'

export default async function PaginaNuevaIncidencia() {
  await exigirPermiso('accederEntrenador')
  return (
    <Suspense fallback={<div className="flex items-center justify-center py-16 font-body text-sm text-text-secondary">Cargando…</div>}>
      <FormularioIncidencia />
    </Suspense>
  )
}
