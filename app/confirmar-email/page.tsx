import FormularioConfirmarEmail from './FormularioConfirmarEmail'
import AuthLayout from '@/layout/AuthLayout'
import { obtenerClubActual } from '@/lib/club'

/** Enlace del email de "Confirma tu nuevo correo" (feature #675, Ajustes › Administrador). */
export default async function PaginaConfirmarEmail({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams
  const club = await obtenerClubActual()

  return (
    <AuthLayout club={club} titulo="Confirma tu nuevo correo" subtitulo="Pulsa el botón para empezar a usarlo en tu cuenta.">
      <FormularioConfirmarEmail token={token ?? ''} />
    </AuthLayout>
  )
}
