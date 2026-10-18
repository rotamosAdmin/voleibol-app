import { redirect } from 'next/navigation'
import { Home, Users, Layers3, CalendarClock, MapPin, ArrowRight, BarChart3, Inbox, Ellipsis, FileText, Settings, Trophy } from 'lucide-react'
import { Suspense } from 'react'
import AppLayout from '@/layout/AppLayout'
import PatrocinadoresCabecera from '@/components/patrocinadores/PatrocinadoresCabecera'
import PatrocinadoresPie from '@/components/patrocinadores/PatrocinadoresPie'
import ProveedorAnalisisRival from '@/components/partidos/ProveedorAnalisisRival'
import AdminSidebar from '@/components/ui/AdminSidebar'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import EnlacePrivacidad from '@/components/ui/EnlacePrivacidad'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad } from '@/lib/auth/roles'
import { puede, type Permiso } from '@/lib/auth/permisos'
import { obtenerClubActual } from '@/lib/club'
import { usuarioCabecera } from '@/lib/cuentaPropia'
import { obtenerAnalisisRivalAction, obtenerResultadosJornadaAction } from '@/lib/actions/analisisRival'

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
// Cada entrada lleva el permiso que hace falta para verla (feature #581): la
// secretaria solo tiene Personas y Privacidad; el director técnico (feature
// #603), todo salvo Personas; el responsable de material (feature #604),
// Pabellones, Operaciones, Estadísticas y Privacidad. Sin permiso = visible
// para todo el que entra en /admin. `ocultarCon`: se oculta a quien tiene
// ese otro permiso (ver TABS_MOBILE).
type Enlace = { href: string; label: string; icon: React.ReactNode; permiso?: Permiso; ocultarCon?: Permiso; modal?: 'privacidad' }

const ENLACES: Enlace[] = [
  { href: '/admin', label: 'Resumen', icon: <Home size={20} strokeWidth={1.75} />, permiso: 'gestionarDeportivo' },
  { href: '/admin/temporadas', label: 'Temporadas', icon: <Layers3 size={20} strokeWidth={1.75} />, permiso: 'gestionarDeportivo' },
  { href: '/admin/pabellones', label: 'Pabellones y canchas', icon: <MapPin size={20} strokeWidth={1.75} />, permiso: 'verPabellones' },
  { href: '/admin/cuadrante', label: 'Cuadrante', icon: <CalendarClock size={20} strokeWidth={1.75} />, permiso: 'gestionarDeportivo' },
  // Feature #632: mismo balón que "Próximos partidos" del Resumen, cuyo "Ver todos" lleva aquí.
  { href: '/admin/partidos', label: 'Partidos', icon: <VolleyballIcon size={20} />, permiso: 'gestionarDeportivo' },
  // Feature #828: ligas organizadas por el propio club; `Trophy` ya identifica las competiciones (Equipos › Competición).
  { href: '/admin/ligas', label: 'Torneos y Ligas', icon: <Trophy size={20} strokeWidth={1.75} />, permiso: 'gestionarDeportivo' },
  { href: '/admin/personas', label: 'Personas', icon: <Users size={20} strokeWidth={1.75} />, permiso: 'gestionarPersonas' },
  { href: '/admin/operaciones', label: 'Operaciones', icon: <Inbox size={20} strokeWidth={1.75} />, permiso: 'accederOperaciones' },
  { href: '/admin/reasignaciones', label: 'Reasignaciones', icon: <ArrowRight size={20} strokeWidth={1.75} />, permiso: 'gestionarDeportivo' },
  { href: '/admin/estadisticas', label: 'Estadísticas', icon: <BarChart3 size={20} strokeWidth={1.75} />, permiso: 'verEstadisticas' },
  // Política de privacidad (feature #577): página pública fuera de este
  // layout (/privacidad). `FileText` y no `ShieldCheck`, que ya identifica
  // el bloque "Administración" de las fichas de persona.
  { href: '/privacidad', label: 'Privacidad', modal: 'privacidad', icon: <FileText size={20} strokeWidth={1.75} /> },
]

// Bloque "Administración" al pie del sidebar (feature #670, mockup
// public/Mocks/adjustments/Identidad_Desktop.png): configuración de la
// instalación, solo para el admin (`gestionarClub`). En móvil, en "Más".
const ENLACES_ADMINISTRACION: Enlace[] = [
  { href: '/admin/ajustes', label: 'Ajustes', icon: <Settings size={20} strokeWidth={1.75} />, permiso: 'gestionarClub' },
]

// BottomNav de Admin (issue #321) — mismo patrón que Entrenador
// (app/entrenador/layout.tsx): accesos directos + "Más" con el resto de
// ENLACES que no caben en las 4 columnas de móvil. "Equipos" (ShieldCheck)
// pasó a ser "Temporadas" (issue #362, mismo icono que en ENLACES) — ver
// comentario de ENLACES arriba.
const TABS_MOBILE: Enlace[] = [
  { href: '/admin', label: 'Inicio', icon: <Home size={20} strokeWidth={2.25} />, permiso: 'gestionarDeportivo' },
  { href: '/admin/personas', label: 'Personas', icon: <Users size={20} strokeWidth={2.25} />, permiso: 'gestionarPersonas' },
  { href: '/admin/temporadas', label: 'Temporadas', icon: <Layers3 size={20} strokeWidth={2.25} />, permiso: 'gestionarDeportivo' },
  { href: '/admin/mas', label: 'Más', icon: <Ellipsis size={20} strokeWidth={2.25} />, permiso: 'gestionarDeportivo' },
  // Sin "Más" (responsable de material, feature #604), sus módulos van
  // directos al BottomNav; con "Más" (admin, director técnico) ya están
  // dentro de ella y no se repiten.
  { href: '/admin/operaciones', label: 'Operaciones', icon: <Inbox size={20} strokeWidth={2.25} />, permiso: 'accederOperaciones', ocultarCon: 'gestionarDeportivo' },
  { href: '/admin/pabellones', label: 'Pabellones', icon: <MapPin size={20} strokeWidth={2.25} />, permiso: 'verPabellones', ocultarCon: 'gestionarDeportivo' },
  { href: '/admin/estadisticas', label: 'Estadísticas', icon: <BarChart3 size={20} strokeWidth={2.25} />, permiso: 'verEstadisticas', ocultarCon: 'gestionarDeportivo' },
]

export default async function LayoutAdmin({ children }: { children: React.ReactNode }) {
  const club = await obtenerClubActual()
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const identidad = await obtenerIdentidad(usuarioId)

  if (!identidad || !puede(identidad, 'accederAdmin')) redirect('/')

  const visibles = (enlaces: Enlace[]) =>
    enlaces
      .filter((enlace) => !enlace.permiso || puede(identidad, enlace.permiso))
      .filter((enlace) => !enlace.ocultarCon || !puede(identidad, enlace.ocultarCon))
      .map(({ href, label, icon, modal }) => ({ href, label, icon, modal }))

  return (
    <AppLayout
      club={club}
      usuario={usuarioCabecera(identidad, '/admin/cuenta')}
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
      sidebar={<AdminSidebar items={visibles(ENLACES)} seccion={{ titulo: 'Administración', items: visibles(ENLACES_ADMINISTRACION) }} />}
      tabsMobile={visibles(TABS_MOBILE)}
      // Sin "Más" (secretaria, responsable de material), Privacidad no tiene sitio en el BottomNav:
      // mismo pie que Deportista/Familia (feature #577).
      pie={puede(identidad, 'gestionarDeportivo') ? undefined : <EnlacePrivacidad />}
    >
      {/* Feature #799: análisis del rival en los detalles de partido. */}
      <ProveedorAnalisisRival cargar={obtenerAnalisisRivalAction} cargarJornada={obtenerResultadosJornadaAction}>{children}</ProveedorAnalisisRival>
    </AppLayout>
  )
}
