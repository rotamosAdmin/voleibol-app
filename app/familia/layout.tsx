import { redirect } from 'next/navigation'
import { Home, CalendarDays, Send } from 'lucide-react'
import AppLayout from '@/layout/AppLayout'
import BotonCerrarSesion from '@/app/entrenador/BotonCerrarSesion'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import EnlacePrivacidad from '@/components/ui/EnlacePrivacidad'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad, tieneRol } from '@/lib/auth/roles'
import { obtenerClubActual } from '@/lib/club'

// Familia/Calendario siempre visibles (issue #328); Mis equipos se añade
// solo cuando la persona tiene también rol deportista (issue #305) — deportista y
// tutor son rutas independientes que ya no se expulsan entre sí, así que esa
// tab de más es la forma de moverse entre ambas.
const TABS_BASE = [
  { href: '/familia', label: 'Familia' },
  { href: '/familia/calendario', label: 'Calendario' },
  { href: '/familia/solicitud/nueva', label: 'Solicitud' },
]
const TAB_DEPORTISTA = { href: '/deportista', label: 'Mis equipos' }

const TABS_MOBILE_BASE = [
  { href: '/familia', label: 'Familia', icon: <Home size={20} strokeWidth={2.25} /> },
  { href: '/familia/calendario', label: 'Calendario', icon: <CalendarDays size={20} strokeWidth={2.25} /> },
  { href: '/familia/solicitud/nueva', label: 'Solicitud', icon: <Send size={20} strokeWidth={2.25} /> },
]
const TAB_MOBILE_DEPORTISTA = { href: '/deportista', label: 'Mis equipos', icon: <VolleyballIcon size={20} /> }

export default async function LayoutFamilia({ children }: { children: React.ReactNode }) {
  const club = await obtenerClubActual()
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const identidad = await obtenerIdentidad(usuarioId)

  if (tieneRol(identidad, 'admin')) redirect('/admin')
  if (tieneRol(identidad, 'entrenador')) redirect('/entrenador')
  if (!tieneRol(identidad, 'tutor')) redirect('/')

  const esTambienDeportista = tieneRol(identidad, 'deportista')

  return (
    <AppLayout
      nombreClub={club.nombre}
      nombre={identidad?.nombre ?? undefined}
      acciones={<BotonCerrarSesion />}
      tabs={esTambienDeportista ? [...TABS_BASE, TAB_DEPORTISTA] : TABS_BASE}
      tabsMobile={esTambienDeportista ? [...TABS_MOBILE_BASE, TAB_MOBILE_DEPORTISTA] : TABS_MOBILE_BASE}
      pie={<EnlacePrivacidad />}
    >
      {children}
    </AppLayout>
  )
}
