import FormularioAceptarInvitacion from './FormularioAceptarInvitacion'
import AuthLayout from '@/layout/AuthLayout'

export default async function PaginaAceptarInvitacion({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams

  return (
    <AuthLayout
      titulo="Crea tu contraseña"
      subtitulo="Te han invitado como entrenador/a. Elige una contraseña de al menos 6 caracteres para entrar por primera vez."
    >
      <FormularioAceptarInvitacion token={token ?? ''} />
    </AuthLayout>
  )
}
