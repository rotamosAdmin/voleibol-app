import { CalendarDays } from 'lucide-react'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import EnlacePrivacidad from '@/components/ui/EnlacePrivacidad'
import LayoutArea from '@/layout/LayoutArea'
import { cargarLayoutArea } from '@/lib/auth/cargarLayoutArea'
import { redireccionArea } from '@/lib/auth/areas'

// Quien además es entrenador o tutor cambia de área con el selector de
// `LayoutArea` (feature #613), no con una pestaña de más.
const TABS = [
  { href: '/deportista', label: 'Mi actividad' },
  { href: '/deportista/calendario', label: 'Calendario' },
]

const TABS_MOBILE = [
  { href: '/deportista', label: 'Mi actividad', icon: <VolleyballIcon size={20} /> },
  { href: '/deportista/calendario', label: 'Calendario', icon: <CalendarDays size={20} strokeWidth={2.25} /> },
]

export default async function LayoutDeportista({ children }: { children: React.ReactNode }) {
  const { club, identidad } = await cargarLayoutArea(redireccionArea('deportista'))

  return (
    <LayoutArea
      club={club}
      identidad={identidad}
      hrefCuenta="/deportista/cuenta"
      rutaEquipo="/deportista/equipo"
      area="deportista"
      tabs={TABS}
      tabsMobile={TABS_MOBILE}
      pie={<EnlacePrivacidad />}
    >
      {children}
    </LayoutArea>
  )
}
