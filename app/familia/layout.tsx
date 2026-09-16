import { redirect } from 'next/navigation'
import { Home } from 'lucide-react'
import AppLayout from '@/layout/AppLayout'
import BotonCerrarSesion from '@/app/entrenador/BotonCerrarSesion'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad, tieneRol } from '@/lib/auth/roles'
import { obtenerClubActual } from '@/lib/club'

// Solo se muestran cuando la persona tiene también rol jugador (issue #305):
// jugador y tutor son rutas independientes que ya no se expulsan entre sí,
// así que estas tabs son la forma de moverse entre ambas.
const TABS = [
  { href: '/jugador', label: 'Mis equipos' },
  { href: '/familia', label: 'Familia' },
]

const TABS_MOBILE = [
  { href: '/jugador', label: 'Mis equipos', icon: <VolleyballIcon size={20} /> },
  { href: '/familia', label: 'Familia', icon: <Home size={20} strokeWidth={2.25} /> },
]

export default async function LayoutFamilia({ children }: { children: React.ReactNode }) {
  const club = await obtenerClubActual()
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const identidad = await obtenerIdentidad(usuarioId)

  if (tieneRol(identidad, 'admin')) redirect('/admin')
  if (tieneRol(identidad, 'entrenador')) redirect('/entrenador')
  if (!tieneRol(identidad, 'tutor')) redirect('/')

  const esTambienJugador = tieneRol(identidad, 'jugador')

  return (
    <AppLayout
      nombreClub={club.nombre}
      nombre={identidad?.nombre ?? undefined}
      acciones={<BotonCerrarSesion />}
      tabs={esTambienJugador ? TABS : undefined}
      tabsMobile={esTambienJugador ? TABS_MOBILE : undefined}
    >
      {children}
    </AppLayout>
  )
}
