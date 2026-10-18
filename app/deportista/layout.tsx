import { redirect } from 'next/navigation'
import { Home, CalendarDays } from 'lucide-react'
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
  const club = await obtenerClubActual()
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const identidad = await obtenerIdentidad(usuarioId)

  if (puede(identidad, 'gestionarDeportivo')) redirect('/admin')
  if (puede(identidad, 'accederEntrenador')) redirect('/entrenador')
  if (!identidad || !puede(identidad, 'accederDeportista')) redirect('/')

  const esTambienTutor = puede(identidad, 'accederFamilia')

  return (
    <AppLayout
      club={club}
      usuario={usuarioCabecera(identidad, '/deportista/cuenta')}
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
      tabs={esTambienTutor ? [...TABS_BASE, TAB_FAMILIA] : TABS_BASE}
      tabsMobile={esTambienTutor ? [...TABS_MOBILE_BASE, TAB_MOBILE_FAMILIA] : TABS_MOBILE_BASE}
      pie={<EnlacePrivacidad />}
    >
      {/* Feature #799: análisis del rival en los detalles de partido. */}
      <ProveedorAnalisisRival cargar={obtenerAnalisisRivalAction} cargarJornada={obtenerResultadosJornadaAction}>{children}</ProveedorAnalisisRival>
    </AppLayout>
  )
}
