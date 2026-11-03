import AuthLayout from '@/layout/AuthLayout'
import { obtenerClubActual } from '@/lib/club'
import FormularioVerificarCodigo from './FormularioVerificarCodigo'

/**
 * Segundo paso del login (techdebt #1056), para las cuentas con la
 * verificación en dos pasos: tras la contraseña, Google o un enlace del
 * email. Sin sesión todavía: el login a medias va en su propia cookie
 * (`lib/auth/verificacionPendiente.ts`), y si caduca la acción lo dice.
 */
export default async function PaginaVerificarCodigo() {
  const club = await obtenerClubActual()

  return (
    <AuthLayout
      club={club}
      titulo="Verificación en dos pasos"
      subtitulo="Escribe el código de 6 cifras que te muestra la app de autenticación de tu móvil."
    >
      <FormularioVerificarCodigo />
    </AuthLayout>
  )
}
