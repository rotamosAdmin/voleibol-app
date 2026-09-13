import FormularioAceptarInvitacion from './FormularioAceptarInvitacion'
import AuthLayout from '@/layout/AuthLayout'
import { obtenerClubActual } from '@/lib/club'

export default async function PaginaAceptarInvitacion({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams
  const club = await obtenerClubActual()

  return (
    <AuthLayout
      nombreClub={club.nombre}
      titulo="Crea tu contraseña"
      subtitulo={`Te han invitado a Gestión ${club.nombre}. Elige una contraseña de al menos 6 caracteres para entrar por primera vez.`}
    >
      <FormularioAceptarInvitacion token={token ?? ''} />
    </AuthLayout>
  )
}
