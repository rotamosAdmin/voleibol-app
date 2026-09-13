import { redirect } from 'next/navigation'
import AppLayout from '@/layout/AppLayout'
import BotonCerrarSesion from '@/app/entrenador/BotonCerrarSesion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad, tieneRol } from '@/lib/auth/roles'
import { obtenerClubActual } from '@/lib/club'

export default async function LayoutFamilia({ children }: { children: React.ReactNode }) {
  const club = await obtenerClubActual()
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const identidad = await obtenerIdentidad(usuarioId)

  if (tieneRol(identidad, 'admin')) redirect('/admin')
  if (tieneRol(identidad, 'entrenador')) redirect('/entrenador')
  if (tieneRol(identidad, 'jugador')) redirect('/jugador')
  if (!tieneRol(identidad, 'familia')) redirect('/')

  return (
    <AppLayout nombreClub={club.nombre} nombre={identidad?.nombre ?? undefined} acciones={<BotonCerrarSesion />}>
      {children}
    </AppLayout>
  )
}
