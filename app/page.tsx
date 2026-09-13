import { redirect } from 'next/navigation'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad, tieneRol } from '@/lib/auth/roles'

export default async function PaginaInicio() {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const identidad = await obtenerIdentidad(usuarioId)

  if (tieneRol(identidad, 'admin')) {
    redirect('/admin')
  }

  // De momento, si no es admin, lo mandamos a una ruta pendiente de construir
  redirect('/entrenador')
}
