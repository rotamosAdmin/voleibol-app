import { redirect } from 'next/navigation'
import { FileText } from 'lucide-react'
import { Suspense } from 'react'
import AppLayout from '@/layout/AppLayout'
import PatrocinadoresCabecera from '@/components/patrocinadores/PatrocinadoresCabecera'
import PatrocinadoresPie from '@/components/patrocinadores/PatrocinadoresPie'
import AdminSidebar from '@/components/ui/AdminSidebar'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad } from '@/lib/auth/roles'
import { puede, rutaInicial } from '@/lib/auth/permisos'
import { obtenerClubActual } from '@/lib/club'
import { usuarioCabecera } from '@/lib/cuentaPropia'

// Área del árbitro (feature #831): los partidos de liga y nada más. Mismo
// sidebar y BottomNav que Admin y Entrenador; los iconos son los de cada
// concepto en el resto de la app (el balón de Partidos y `FileText` de
// Privacidad). Sin patrocinadores de pago ni datos de personas.
const ENLACES = [
  { href: '/arbitro', label: 'Partidos', icon: <VolleyballIcon size={20} /> },
  { href: '/privacidad', label: 'Privacidad', modal: 'privacidad' as const, icon: <FileText size={20} strokeWidth={1.75} /> },
]

// Iconos ya renderizados (elemento, no componente): ver el comentario de TABS_MOBILE de app/entrenador/layout.tsx.
const TABS_MOBILE = [
  { href: '/arbitro', label: 'Partidos', icon: <VolleyballIcon size={20} /> },
  { href: '/privacidad', label: 'Privacidad', modal: 'privacidad' as const, icon: <FileText size={20} strokeWidth={2.25} /> },
]

export default async function LayoutArbitro({ children }: { children: React.ReactNode }) {
  const club = await obtenerClubActual()
  const usuarioId = await obtenerUsuarioActual()

  if (!usuarioId) redirect('/login')

  const identidad = await obtenerIdentidad(usuarioId)
  // Quien no es árbitro vuelve a su área (o a /sin-acceso): `rutaInicial` nunca devuelve /arbitro si no puede entrar.
  if (!identidad || !puede(identidad, 'accederArbitro')) redirect(rutaInicial(identidad))

  return (
    <AppLayout
      club={club}
      usuario={usuarioCabecera(identidad, '/arbitro/cuenta')}
      acciones={
        <Suspense fallback={null}>
          <PatrocinadoresCabecera />
        </Suspense>
      }
      patrocinadores={
        <Suspense fallback={null}>
          <PatrocinadoresPie />
        </Suspense>
      }
      sidebar={<AdminSidebar items={ENLACES} />}
      tabsMobile={TABS_MOBILE}
    >
      {children}
    </AppLayout>
  )
}
