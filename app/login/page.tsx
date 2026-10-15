import { Suspense } from 'react'
import AuthLayout from '@/layout/AuthLayout'
import { obtenerClubActual } from '@/lib/club'
import PatrocinadoresLogin from '@/components/patrocinadores/PatrocinadoresLogin'
import FormularioLogin from './FormularioLogin'

export default async function PaginaLogin() {
  const club = await obtenerClubActual()

  return (
    <AuthLayout club={club} titulo="Iniciar sesión">
      {/* useSearchParams (mensaje de error tras /api/auth/google) exige
          Suspense — issue #502. */}
      <Suspense fallback={null}>
        <FormularioLogin />
      </Suspense>
      {/* Feature #813: aparte, para que el formulario no espere a los
          patrocinadores ni dependa de que se carguen. */}
      <Suspense fallback={null}>
        <PatrocinadoresLogin />
      </Suspense>
    </AuthLayout>
  )
}
