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

  if (tieneRol(identidad, 'entrenador')) {
    redirect('/entrenador')
  }

  if (tieneRol(identidad, 'jugador')) {
    redirect('/jugador')
  }

  if (tieneRol(identidad, 'familia')) {
    redirect('/familia')
  }

  // De momento, cualquier otro rol (o ninguno) se manda a una ruta pendiente
  // de construir
  redirect('/entrenador')
}
