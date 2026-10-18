import { redirect } from 'next/navigation'
import { Home, CalendarDays, Send } from 'lucide-react'
import { Suspense } from 'react'
import AppLayout from '@/layout/AppLayout'
import PatrocinadoresCabecera from '@/components/patrocinadores/PatrocinadoresCabecera'
import PatrocinadoresPie from '@/components/patrocinadores/PatrocinadoresPie'
import ProveedorAnalisisRival from '@/components/partidos/ProveedorAnalisisRival'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import EnlacePrivacidad from '@/components/ui/EnlacePrivacidad'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad } from '@/lib/auth/roles'
import { puede } from '@/lib/auth/permisos'
import { obtenerClubActual } from '@/lib/club'
import { usuarioCabecera } from '@/lib/cuentaPropia'
import { obtenerAnalisisRivalAction, obtenerResultadosJornadaAction } from '@/lib/actions/analisisRival'

// Familia/Calendario siempre visibles (issue #328); Mi actividad se añade
// solo cuando la persona tiene también rol deportista (issue #305) — deportista y
// tutor son rutas independientes que ya no se expulsan entre sí, así que esa
// tab de más es la forma de moverse entre ambas.
const TABS_BASE = [
  { href: '/familia', label: 'Familia' },
  { href: '/familia/calendario', label: 'Calendario' },
  { href: '/familia/solicitud/nueva', label: 'Solicitud' },
]
const TAB_DEPORTISTA = { href: '/deportista', label: 'Mi actividad' }

const TABS_MOBILE_BASE = [
  { href: '/familia', label: 'Familia', icon: <Home size={20} strokeWidth={2.25} /> },
  { href: '/familia/calendario', label: 'Calendario', icon: <CalendarDays size={20} strokeWidth={2.25} /> },
  { href: '/familia/solicitud/nueva', label: 'Solicitud', icon: <Send size={20} strokeWidth={2.25} /> },
]
const TAB_MOBILE_DEPORTISTA = { href: '/deportista', label: 'Mi actividad', icon: <VolleyballIcon size={20} /> }

export default async function LayoutFamilia({ children }: { children: React.ReactNode }) {
  const club = await obtenerClubActual()
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const identidad = await obtenerIdentidad(usuarioId)

  if (puede(identidad, 'gestionarDeportivo')) redirect('/admin')
  if (puede(identidad, 'accederEntrenador')) redirect('/entrenador')
  if (!identidad || !puede(identidad, 'accederFamilia')) redirect('/')

  const esTambienDeportista = puede(identidad, 'accederDeportista')

  return (
    <AppLayout
      club={club}
      usuario={usuarioCabecera(identidad, '/familia/cuenta')}
      // Feature #814: «Patrocinadores» a la izquierda del usuario, sin que la cabecera espere a la consulta.
      acciones={
        <Suspense fallback={null}>
          <PatrocinadoresCabecera />
        </Suspense>
      }
      // Feature #815: franja de patrocinadores al final del contenido, sin que este espere a la consulta.
      patrocinadores={
        <Suspense fallback={null}>
          <PatrocinadoresPie />
        </Suspense>
      }
      tabs={esTambienDeportista ? [...TABS_BASE, TAB_DEPORTISTA] : TABS_BASE}
      tabsMobile={esTambienDeportista ? [...TABS_MOBILE_BASE, TAB_MOBILE_DEPORTISTA] : TABS_MOBILE_BASE}
      pie={<EnlacePrivacidad />}
    >
      {/* Feature #799: análisis del rival en los detalles de partido. */}
      <ProveedorAnalisisRival cargar={obtenerAnalisisRivalAction} cargarJornada={obtenerResultadosJornadaAction}>{children}</ProveedorAnalisisRival>
    </AppLayout>
  )
}
