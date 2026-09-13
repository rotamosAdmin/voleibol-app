import AuthLayout from '@/layout/AuthLayout'
import { obtenerClubActual } from '@/lib/club'
import FormularioLogin from './FormularioLogin'

export default async function PaginaLogin() {
  const club = await obtenerClubActual()

  return (
    <AuthLayout nombreClub={club.nombre} titulo="Iniciar sesión">
      <FormularioLogin />
    </AuthLayout>
  )
}
