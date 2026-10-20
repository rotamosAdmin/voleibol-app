import FormularioRestablecerContrasena from './FormularioRestablecerContrasena'
import AuthLayout from '@/layout/AuthLayout'
import { obtenerClubActual } from '@/lib/club'
import { LONGITUD_MINIMA_CONTRASENA } from '@/lib/auth/validarContrasena'

export default async function PaginaRestablecerContrasena({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams
  const club = await obtenerClubActual()

  return (
    <AuthLayout
      club={club}
      titulo="Crea tu nueva contraseña"
      subtitulo={`Elige una contraseña de al menos ${LONGITUD_MINIMA_CONTRASENA} caracteres. Se cerrará la sesión en tus otros dispositivos.`}
    >
      <FormularioRestablecerContrasena token={token ?? ''} />
    </AuthLayout>
  )
}
