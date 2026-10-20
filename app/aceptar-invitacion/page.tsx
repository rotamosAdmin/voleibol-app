import FormularioAceptarInvitacion from './FormularioAceptarInvitacion'
import AuthLayout from '@/layout/AuthLayout'
import { obtenerClubActual } from '@/lib/club'
import { LONGITUD_MINIMA_CONTRASENA } from '@/lib/auth/validarContrasena'

export default async function PaginaAceptarInvitacion({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams
  const club = await obtenerClubActual()

  return (
    <AuthLayout
      club={club}
      titulo="Crea tu contraseña"
      subtitulo={`Te han invitado a ${club.nombre}. Elige una contraseña de al menos ${LONGITUD_MINIMA_CONTRASENA} caracteres para entrar por primera vez.`}
    >
      <FormularioAceptarInvitacion token={token ?? ''} />
    </AuthLayout>
  )
}
