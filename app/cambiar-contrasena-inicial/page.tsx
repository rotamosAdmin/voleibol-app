import AuthLayout from '@/layout/AuthLayout'
import { obtenerClubActual } from '@/lib/club'
import { LONGITUD_MINIMA_CONTRASENA } from '@/lib/auth/validarContrasena'
import FormularioCambiarContrasenaInicial from './FormularioCambiarContrasenaInicial'

export default async function PaginaCambiarContrasenaInicial() {
  const club = await obtenerClubActual()

  return (
    <AuthLayout
      club={club}
      titulo="Cambia tu contraseña"
      subtitulo={`Has entrado con una contraseña que te ha dado el club. Elige una propia de al menos ${LONGITUD_MINIMA_CONTRASENA} caracteres para poder continuar. Se cerrará la sesión en tus otros dispositivos.`}
    >
      <FormularioCambiarContrasenaInicial />
    </AuthLayout>
  )
}
