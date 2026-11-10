import { Home, CalendarDays, Send } from 'lucide-react'
import EnlacePrivacidad from '@/components/ui/EnlacePrivacidad'
import LayoutArea from '@/layout/LayoutArea'
import { cargarLayoutArea } from '@/lib/auth/cargarLayoutArea'
import { redireccionArea } from '@/lib/auth/areas'

// Quien además es entrenador o deportista cambia de área con el selector de
// `LayoutArea` (feature #613), no con una pestaña de más.
const TABS = [
  { href: '/familia', label: 'Familia' },
  { href: '/familia/calendario', label: 'Calendario' },
  { href: '/familia/solicitud/nueva', label: 'Solicitud' },
]

const TABS_MOBILE = [
  { href: '/familia', label: 'Familia', icon: <Home size={20} strokeWidth={2.25} /> },
  { href: '/familia/calendario', label: 'Calendario', icon: <CalendarDays size={20} strokeWidth={2.25} /> },
  { href: '/familia/solicitud/nueva', label: 'Solicitud', icon: <Send size={20} strokeWidth={2.25} /> },
]

export default async function LayoutFamilia({ children }: { children: React.ReactNode }) {
  const { club, identidad } = await cargarLayoutArea(redireccionArea('familia'))

  return (
    <LayoutArea
      club={club}
      identidad={identidad}
      hrefCuenta="/familia/cuenta"
      rutaEquipo="/familia/equipo"
      area="familia"
      tabs={TABS}
      tabsMobile={TABS_MOBILE}
      pie={<EnlacePrivacidad />}
    >
      {children}
    </LayoutArea>
  )
}
