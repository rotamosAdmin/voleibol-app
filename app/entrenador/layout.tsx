import { redirect } from 'next/navigation'
import AppLayout from '@/layout/AppLayout'
import BotonCerrarSesion from './BotonCerrarSesion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad, tieneRol } from '@/lib/auth/roles'
import { obtenerClubActual } from '@/lib/club'

const TABS = [
  { href: '/entrenador', label: 'Inicio' },
  { href: '/entrenador/cuadrante', label: 'Cuadrante' },
  { href: '/entrenador/puntual', label: 'Entrenamiento puntual' },
  { href: '/entrenador/incidencia/nueva', label: 'Incidencia general' },
]

export default async function LayoutEntrenador({ children }: { children: React.ReactNode }) {
  const club = await obtenerClubActual()
  const usuarioId = await obtenerUsuarioActual()

  let nombre: string | null = null
  if (usuarioId) {
    const identidad = await obtenerIdentidad(usuarioId)

    if (tieneRol(identidad, 'admin')) redirect('/admin')
    if (!tieneRol(identidad, 'entrenador') && tieneRol(identidad, 'jugador')) redirect('/jugador')

    nombre = identidad?.nombre ?? identidad?.email ?? null
  }

  return (
    <AppLayout nombreClub={club.nombre} nombre={nombre ?? undefined} acciones={<BotonCerrarSesion />} tabs={TABS}>
      {children}
    </AppLayout>
  )
}
