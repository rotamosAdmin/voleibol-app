import { redirect } from 'next/navigation'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad, type IdentidadUsuario } from '@/lib/auth/roles'
import { obtenerClubActual, type Club } from '@/lib/club'

/**
 * Arranque común de los layouts de las cinco áreas (admin, entrenador,
 * deportista, familia, árbitro): club, sesión, identidad y la redirección de
 * quien no pertenece a esa área. Sin sesión va a `/login`; después, `redirigir`
 * decide a dónde manda la identidad (`null` = se queda) y, sin identidad, se
 * vuelve a `/`. Club e identidad salen de las lecturas con `cache()` por
 * petición, así que la página no las repite (techdebt #899).
 */
export async function cargarLayoutArea(
  redirigir: (identidad: IdentidadUsuario | null) => string | null
): Promise<{ club: Club; identidad: IdentidadUsuario }> {
  const club = await obtenerClubActual()
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const identidad = await obtenerIdentidad(usuarioId)
  const destino = redirigir(identidad)
  if (destino) redirect(destino)
  if (!identidad) redirect('/')

  return { club, identidad }
}
