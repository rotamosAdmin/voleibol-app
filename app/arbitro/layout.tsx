import { FileText } from 'lucide-react'
import AdminSidebar from '@/components/ui/AdminSidebar'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import { puede, rutaInicial } from '@/lib/auth/permisos'
import LayoutArea from '@/layout/LayoutArea'
import { cargarLayoutArea } from '@/lib/auth/cargarLayoutArea'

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
  // Quien no es árbitro vuelve a su área (o a /sin-acceso): `rutaInicial` nunca devuelve /arbitro si no puede entrar.
  const { club, identidad } = await cargarLayoutArea((identidad) =>
    !identidad || !puede(identidad, 'accederArbitro') ? rutaInicial(identidad) : null
  )

  return (
    <LayoutArea
      club={club}
      identidad={identidad}
      hrefCuenta="/arbitro/cuenta"
      sinAnalisisRival
      sidebar={<AdminSidebar items={ENLACES} />}
      tabsMobile={TABS_MOBILE}
    >
      {children}
    </LayoutArea>
  )
}
