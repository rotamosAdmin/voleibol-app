import { redirect } from 'next/navigation'
import AuthLayout from '@/layout/AuthLayout'
import { obtenerClubActual } from '@/lib/club'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import AltaSegundoFactor from '@/components/cuenta/AltaSegundoFactor'

/**
 * Pantalla obligatoria (techdebt #1056): `proxy.ts` trae aquí a quien tiene
 * un rol de gestión y aún no ha activado la verificación en dos pasos, como
 * hace con /cambiar-contrasena-inicial, hasta que la activa.
 */
export default async function PaginaConfigurarVerificacion() {
  if (!(await obtenerUsuarioActual())) redirect('/login')
  const club = await obtenerClubActual()

  return (
    <AuthLayout
      club={club}
      titulo="Verificación en dos pasos"
      subtitulo="Tu cuenta gestiona datos del club: además de la contraseña, al entrar te pediremos un código de la app de tu móvil. Actívala para continuar."
    >
      <AltaSegundoFactor destinoAlTerminar="/" textoTerminar="He guardado los códigos, continuar" />
    </AuthLayout>
  )
}
