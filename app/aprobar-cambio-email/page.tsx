import FormularioConfirmarEmail from '@/app/confirmar-email/FormularioConfirmarEmail'
import AuthLayout from '@/layout/AuthLayout'
import { obtenerClubActual } from '@/lib/club'

/**
 * Enlace del email «Aprueba el cambio de correo» (feature #1084): el primer
 * paso de un cambio del correo de acceso, desde el buzón de quien lo pidió.
 */
export default async function PaginaAprobarCambioEmail({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams
  const club = await obtenerClubActual()

  return (
    <AuthLayout
      club={club}
      titulo="Aprueba el cambio de correo"
      subtitulo="Pulsa el botón solo si has pedido tú el cambio. Después habrá que confirmarlo desde la dirección nueva."
    >
      <FormularioConfirmarEmail token={token ?? ''} paso="aprobar" />
    </AuthLayout>
  )
}
