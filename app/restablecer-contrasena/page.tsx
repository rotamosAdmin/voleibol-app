import FormularioRestablecerContrasena from './FormularioRestablecerContrasena'
import AuthLayout from '@/layout/AuthLayout'

export default async function PaginaRestablecerContrasena({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams

  return (
    <AuthLayout titulo="Crea tu nueva contraseña" subtitulo="Elige una contraseña de al menos 6 caracteres.">
      <FormularioRestablecerContrasena token={token ?? ''} />
    </AuthLayout>
  )
}
