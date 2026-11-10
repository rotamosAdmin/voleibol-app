import { Home, CalendarDays } from 'lucide-react'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import EnlacePrivacidad from '@/components/ui/EnlacePrivacidad'
import { puede } from '@/lib/auth/permisos'
import LayoutArea from '@/layout/LayoutArea'
import { cargarLayoutArea } from '@/lib/auth/cargarLayoutArea'

// Mi actividad/Calendario siempre visibles (issue #328; "Mi actividad",
// antes "Mis equipos", desde la feature #694); Familia se añade
// solo cuando la persona tiene también rol tutor (issue #305) — deportista y
// tutor son rutas independientes que ya no se expulsan entre sí, así que esa
// tab de más es la forma de moverse entre ambas.
const TABS_BASE = [
  { href: '/deportista', label: 'Mi actividad' },
  { href: '/deportista/calendario', label: 'Calendario' },
]
const TAB_FAMILIA = { href: '/familia', label: 'Familia' }

const TABS_MOBILE_BASE = [
  { href: '/deportista', label: 'Mi actividad', icon: <VolleyballIcon size={20} /> },
  { href: '/deportista/calendario', label: 'Calendario', icon: <CalendarDays size={20} strokeWidth={2.25} /> },
]
const TAB_MOBILE_FAMILIA = { href: '/familia', label: 'Familia', icon: <Home size={20} strokeWidth={2.25} /> }

export default async function LayoutDeportista({ children }: { children: React.ReactNode }) {
  const { club, identidad } = await cargarLayoutArea((identidad) => {
    if (puede(identidad, 'gestionarDeportivo')) return '/admin'
    if (puede(identidad, 'accederEntrenador')) return '/entrenador'
    if (!identidad || !puede(identidad, 'accederDeportista')) return '/'
    return null
  })

  const esTambienTutor = puede(identidad, 'accederFamilia')

  return (
    <LayoutArea
      club={club}
      identidad={identidad}
      hrefCuenta="/deportista/cuenta"
      rutaEquipo="/deportista/equipo"
      tabs={esTambienTutor ? [...TABS_BASE, TAB_FAMILIA] : TABS_BASE}
      tabsMobile={esTambienTutor ? [...TABS_MOBILE_BASE, TAB_MOBILE_FAMILIA] : TABS_MOBILE_BASE}
      pie={<EnlacePrivacidad />}
    >
      {children}
    </LayoutArea>
  )
}
