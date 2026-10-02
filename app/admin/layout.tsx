import { redirect } from 'next/navigation'
import { Home, Users, CalendarDays, MapPin, ArrowRight, BarChart3, Inbox, Ellipsis, FileText } from 'lucide-react'
import AppLayout from '@/layout/AppLayout'
import AdminSidebar from '@/components/ui/AdminSidebar'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad, tieneRol } from '@/lib/auth/roles'
import { obtenerClubActual } from '@/lib/club'
import BotonCerrarSesionAdmin from './BotonCerrarSesionAdmin'

// Iconos: mismos que ya identifican cada módulo en el resto de la app
// (docs/DESIGN.md §6 AdminSidebar, issue #321) — Reasignaciones es el
// fijado en CLAUDE.md, el resto reutiliza el icono ya usado en la
// ficha/página de ese módulo (Temporadas, Cuadrante, Estadísticas) para no
// introducir una segunda asociación icono-concepto.
// Sin entrada propia de "Incidencias" (issue #333): su gestión vive ahora
// dentro de Operaciones, no en una pantalla ni un icono de menú aparte —
// decisión explícita: no crear un elemento de menú por cada tipo de
// operación (incidencia/tarea/alerta/solicitud).
// Sin entrada propia de "Equipos" (issue #362): pasa a ser un submódulo de
// cada temporada (/admin/temporadas/[id]/equipos), no una sección propia de
// Administración — se retira también del BottomNav más abajo.
const ENLACES = [
  { href: '/admin', label: 'Resumen', icon: <Home size={20} strokeWidth={1.75} /> },
  { href: '/admin/temporadas', label: 'Temporadas', icon: <CalendarDays size={20} strokeWidth={1.75} /> },
  { href: '/admin/pabellones', label: 'Pabellones y canchas', icon: <MapPin size={20} strokeWidth={1.75} /> },
  { href: '/admin/cuadrante', label: 'Cuadrante', icon: <CalendarDays size={20} strokeWidth={1.75} /> },
  { href: '/admin/personas', label: 'Personas', icon: <Users size={20} strokeWidth={1.75} /> },
  { href: '/admin/operaciones', label: 'Operaciones', icon: <Inbox size={20} strokeWidth={1.75} /> },
  { href: '/admin/reasignaciones', label: 'Reasignaciones', icon: <ArrowRight size={20} strokeWidth={1.75} /> },
  { href: '/admin/estadisticas', label: 'Estadísticas', icon: <BarChart3 size={20} strokeWidth={1.75} /> },
  // Política de privacidad (feature #577): página pública fuera de este
  // layout (/privacidad). `FileText` y no `ShieldCheck`, que ya identifica
  // el bloque "Administración" de las fichas de persona.
  { href: '/privacidad', label: 'Privacidad', icon: <FileText size={20} strokeWidth={1.75} /> },
]

// BottomNav de Admin (issue #321) — mismo patrón que Entrenador
// (app/entrenador/layout.tsx): accesos directos + "Más" con el resto de
// ENLACES que no caben en las 4 columnas de móvil. "Equipos" (ShieldCheck)
// pasó a ser "Temporadas" (issue #362, mismo icono que en ENLACES) — ver
// comentario de ENLACES arriba.
const TABS_MOBILE = [
  { href: '/admin', label: 'Inicio', icon: <Home size={20} strokeWidth={2.25} /> },
  { href: '/admin/personas', label: 'Personas', icon: <Users size={20} strokeWidth={2.25} /> },
  { href: '/admin/temporadas', label: 'Temporadas', icon: <CalendarDays size={20} strokeWidth={2.25} /> },
  { href: '/admin/mas', label: 'Más', icon: <Ellipsis size={20} strokeWidth={2.25} /> },
]

export default async function LayoutAdmin({ children }: { children: React.ReactNode }) {
  const club = await obtenerClubActual()
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const identidad = await obtenerIdentidad(usuarioId)

  if (!tieneRol(identidad, 'admin')) redirect('/')

  return (
    <AppLayout
      nombreClub={club.nombre}
      acciones={<BotonCerrarSesionAdmin />}
      sidebar={<AdminSidebar items={ENLACES} />}
      tabsMobile={TABS_MOBILE}
    >
      {children}
    </AppLayout>
  )
}
