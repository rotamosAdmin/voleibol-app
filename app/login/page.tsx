import { Suspense } from 'react'
import AuthLayout from '@/layout/AuthLayout'
import { obtenerClubActual } from '@/lib/club'
import FormularioLogin from './FormularioLogin'

export default async function PaginaLogin() {
  const club = await obtenerClubActual()

  return (
    <AuthLayout nombreClub={club.nombre} titulo="Iniciar sesión">
      {/* useSearchParams (mensaje de error tras /api/auth/google) exige
          Suspense — issue #502. */}
      <Suspense fallback={null}>
        <FormularioLogin />
      </Suspense>
    </AuthLayout>
  )
}
