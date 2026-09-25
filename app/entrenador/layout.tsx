import { redirect } from 'next/navigation'
import { Home, CalendarDays, Zap, Ellipsis } from 'lucide-react'
import AppLayout from '@/layout/AppLayout'
import BotonCerrarSesion from './BotonCerrarSesion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad, tieneRol } from '@/lib/auth/roles'
import { obtenerClubActual } from '@/lib/club'

const TABS = [
  { href: '/entrenador', label: 'Inicio' },
  { href: '/entrenador/cuadrante', label: 'Cuadrante' },
  { href: '/entrenador/puntual', label: 'Entrenamiento puntual' },
  { href: '/entrenador/partido', label: 'Partidos' },
  { href: '/entrenador/incidencia/nueva', label: 'Incidencia general' },
  { href: '/entrenador/solicitud/nueva', label: 'Solicitud' },
  { href: '/entrenador/mensaje', label: 'Mensaje al equipo' },
]

// BottomNav (docs/DESIGN.md §21, issue #228): accesos directos + "Más"
// (issue #335, mismo patrón que Admin — app/admin/layout.tsx, issue #321 —
// al introducir el mismo umbral: components/ui/BottomNav.tsx solo soporta
// hasta 4 columnas). Con 6 rutas ya no caben todas directas: Inicio y
// Cuadrante (consulta diaria) y Entreno extra se quedan fijos; Partidos
// (issue #347 — tampoco es una consulta diaria) e Incidencia general y
// Solicitud (acciones puntuales de reporte, no de consulta) se mueven a
// /entrenador/mas — a diferencia de TABS (desktop), que no tiene ese límite
// de columnas y las lista todas directas. Zap es el mismo icono que ya
// identifica "entrenamiento puntual" en el resto de la app (docs/DESIGN.md
// §16.1).
//
// Los iconos van ya renderizados (elemento, no la referencia al
// componente): este layout es un Server Component, y pasar un componente
// Lucide como dato de prop a través de AppLayout hasta BottomNav
// ('use client') revienta con "Only plain objects can be passed to Client
// Components" — como elemento (JSX) sí es serializable, igual que
// `acciones={<BotonCerrarSesion />}` más abajo.
const TABS_MOBILE = [
  { href: '/entrenador', label: 'Inicio', icon: <Home size={20} strokeWidth={2.25} /> },
  { href: '/entrenador/cuadrante', label: 'Cuadrante', icon: <CalendarDays size={20} strokeWidth={2.25} /> },
  { href: '/entrenador/puntual', label: 'Entreno extra', icon: <Zap size={20} strokeWidth={2.25} /> },
  { href: '/entrenador/mas', label: 'Más', icon: <Ellipsis size={20} strokeWidth={2.25} /> },
]

export default async function LayoutEntrenador({ children }: { children: React.ReactNode }) {
  const club = await obtenerClubActual()
  const usuarioId = await obtenerUsuarioActual()

  let nombre: string | null = null
  if (usuarioId) {
    const identidad = await obtenerIdentidad(usuarioId)

    if (tieneRol(identidad, 'admin')) redirect('/admin')
    if (!tieneRol(identidad, 'entrenador') && tieneRol(identidad, 'deportista')) redirect('/deportista')

    nombre = identidad?.nombre ?? identidad?.email ?? null
  }

  return (
    <AppLayout
      nombreClub={club.nombre}
      nombre={nombre ?? undefined}
      acciones={<BotonCerrarSesion />}
      tabs={TABS}
      tabsMobile={TABS_MOBILE}
    >
      {children}
    </AppLayout>
  )
}
