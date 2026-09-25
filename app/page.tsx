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

  // deportista/tutor no son excluyentes entre sí (issue #305): una persona con
  // ambos roles aterriza aquí en deportista por defecto, pero conserva acceso
  // a /familia mediante las tabs que deportista/familia layout muestran cuando
  // detectan el rol doble — este orden es solo el de aterrizaje, no expulsa
  // del otro rol.
  if (tieneRol(identidad, 'deportista')) {
    redirect('/deportista')
  }

  if (tieneRol(identidad, 'tutor')) {
    redirect('/familia')
  }

  // De momento, cualquier otro rol (o ninguno) se manda a una ruta pendiente
  // de construir
  redirect('/entrenador')
}
