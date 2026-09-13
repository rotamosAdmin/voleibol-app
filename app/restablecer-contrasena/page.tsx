import FormularioRestablecerContrasena from './FormularioRestablecerContrasena'
import AuthLayout from '@/layout/AuthLayout'
import { obtenerClubActual } from '@/lib/club'

export default async function PaginaRestablecerContrasena({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams
  const club = await obtenerClubActual()

  return (
    <AuthLayout nombreClub={club.nombre} titulo="Crea tu nueva contraseña" subtitulo="Elige una contraseña de al menos 6 caracteres.">
      <FormularioRestablecerContrasena token={token ?? ''} />
    </AuthLayout>
  )
}
