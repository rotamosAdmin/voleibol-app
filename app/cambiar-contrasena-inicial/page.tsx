import AuthLayout from '@/layout/AuthLayout'
import { obtenerClubActual } from '@/lib/club'
import FormularioCambiarContrasenaInicial from './FormularioCambiarContrasenaInicial'

export default async function PaginaCambiarContrasenaInicial() {
  const club = await obtenerClubActual()

  return (
    <AuthLayout
      nombreClub={club.nombre}
      titulo="Cambia tu contraseña"
      subtitulo="Tu cuenta se creó con una contraseña inicial. Elige una propia para poder continuar."
    >
      <FormularioCambiarContrasenaInicial />
    </AuthLayout>
  )
}
