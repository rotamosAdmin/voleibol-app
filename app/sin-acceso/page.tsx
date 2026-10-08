import { redirect } from 'next/navigation'
import AuthLayout from '@/layout/AuthLayout'
import { obtenerClubActual } from '@/lib/club'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad } from '@/lib/auth/roles'
import { rutaInicial } from '@/lib/auth/permisos'
import EstadoSinAcceso from './EstadoSinAcceso'

/**
 * Aterrizaje de quien tiene sesión pero ningún área de la app — tesorero, o
 * una persona sin roles (bugfix #653). Antes rutaInicial() los mandaba a
 * /entrenador, que ahora expulsa a quien no tiene accederEntrenador: sin esta
 * pantalla, `/` ↔ /entrenador sería un bucle de redirecciones. Con algún
 * área, vuelve a la suya.
 */
export default async function PaginaSinAcceso() {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const [club, identidad] = await Promise.all([obtenerClubActual(), obtenerIdentidad(usuarioId)])
  const destino = rutaInicial(identidad)
  if (destino !== '/sin-acceso') redirect(destino)

  return (
    <AuthLayout nombreClub={club.nombre}>
      <EstadoSinAcceso />
    </AuthLayout>
  )
}
