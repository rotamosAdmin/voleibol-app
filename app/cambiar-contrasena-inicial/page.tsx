import AuthLayout from '@/layout/AuthLayout'
import { obtenerClubActual } from '@/lib/club'
import FormularioCambiarContrasenaInicial from './FormularioCambiarContrasenaInicial'

export default async function PaginaCambiarContrasenaInicial() {
  const club = await obtenerClubActual()

  return (
    <AuthLayout
      nombreClub={club.nombre}
      titulo="Cambia tu contraseña"
      subtitulo="Has entrado con una contraseña que te ha dado el club. Elige una propia para poder continuar."
    >
      <FormularioCambiarContrasenaInicial />
    </AuthLayout>
  )
}
