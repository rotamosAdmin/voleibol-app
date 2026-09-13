import AuthLayout from '@/layout/AuthLayout'
import { obtenerClubActual } from '@/lib/club'
import FormularioRecuperarContrasena from './FormularioRecuperarContrasena'

export default async function PaginaRecuperarContrasena() {
  const club = await obtenerClubActual()

  return (
    <AuthLayout nombreClub={club.nombre} titulo="Recuperar contraseña">
      <FormularioRecuperarContrasena />
    </AuthLayout>
  )
}
