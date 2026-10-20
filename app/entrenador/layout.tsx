import { redirect } from 'next/navigation'
import { Home, CalendarClock, Zap, Ellipsis, Swords, TriangleAlert, Send, MessageSquare, FileText } from 'lucide-react'
import { Suspense } from 'react'
import AppLayout from '@/layout/AppLayout'
import PatrocinadoresCabecera from '@/components/patrocinadores/PatrocinadoresCabecera'
import PatrocinadoresPie from '@/components/patrocinadores/PatrocinadoresPie'
import ProveedorAnalisisRival from '@/components/partidos/ProveedorAnalisisRival'
import AdminSidebar from '@/components/ui/AdminSidebar'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad } from '@/lib/auth/roles'
import { puede } from '@/lib/auth/permisos'
import { obtenerClubActual } from '@/lib/club'
import { usuarioCabecera } from '@/lib/cuentaPropia'
import { obtenerAnalisisRivalAction, obtenerResultadosJornadaAction } from '@/lib/actions/analisisRival'

// Menú lateral de desktop/tablet (issue #565, mockup
// docs/mockups/Staff/VentanaEntrenador_Desktop.png): sustituye a TopTabs y
// reutiliza AdminSidebar tal cual (mismo tamaño de fila que Admin, decisión
// explícita). Las opciones son las que ya tenía TopTabs, no las del mockup
// (Mi semana, Sesiones, Comunicados… no tienen pantalla propia). Iconos: los
// ya fijados en la app para cada concepto — Zap/TriangleAlert (CLAUDE.md),
// Send (Solicitud, BloqueOperacionesAvisos) y Swords/MessageSquare (los de
// /entrenador/mas) en vez de los del mockup, para no tener dos iconos por
// concepto. La caja "Cambiar equipo" y la ilustración del mockup quedan
// fuera (el filtro de equipo vive en BloqueEquiposEntrenador).
const ENLACES = [
  { href: '/entrenador', label: 'Inicio', icon: <Home size={20} strokeWidth={1.75} /> },
  { href: '/entrenador/cuadrante', label: 'Cuadrante', icon: <CalendarClock size={20} strokeWidth={1.75} /> },
  { href: '/entrenador/puntual', label: 'Entrenamiento puntual', icon: <Zap size={20} strokeWidth={1.75} /> },
  { href: '/entrenador/partido', label: 'Partidos', icon: <Swords size={20} strokeWidth={1.75} /> },
  { href: '/entrenador/incidencia/nueva', label: 'Incidencia general', icon: <TriangleAlert size={20} strokeWidth={1.75} /> },
  { href: '/entrenador/solicitud/nueva', label: 'Solicitud', icon: <Send size={20} strokeWidth={1.75} /> },
  { href: '/entrenador/mensaje', label: 'Mensaje al equipo', icon: <MessageSquare size={20} strokeWidth={1.75} /> },
  // Política de privacidad (feature #577): página pública fuera de este
  // layout (/privacidad), mismo icono que en Admin.
  { href: '/privacidad', label: 'Privacidad', modal: 'privacidad' as const, icon: <FileText size={20} strokeWidth={1.75} /> },
]

// BottomNav (docs/DESIGN.md §21, issue #228): accesos directos + "Más"
// (issue #335, mismo patrón que Admin — app/admin/layout.tsx, issue #321 —
// al introducir el mismo umbral: components/ui/BottomNav.tsx solo soporta
// hasta 4 columnas). Con 6 rutas ya no caben todas directas: Inicio y
// Cuadrante (consulta diaria) y Entreno extra se quedan fijos; Partidos
// (issue #347 — tampoco es una consulta diaria) e Incidencia general y
// Solicitud (acciones puntuales de reporte, no de consulta) se mueven a
// /entrenador/mas — a diferencia de ENLACES (sidebar de desktop), que no
// tiene ese límite de columnas y las lista todas directas. Zap es el mismo icono que ya
// identifica "entrenamiento puntual" en el resto de la app (docs/DESIGN.md
// §16.1).
//
// Los iconos van ya renderizados (elemento, no la referencia al
// componente): este layout es un Server Component, y pasar un componente
// Lucide como dato de prop a través de AppLayout hasta BottomNav
// ('use client') revienta con "Only plain objects can be passed to Client
// Components" — como elemento (JSX) sí es serializable.
const TABS_MOBILE = [
  { href: '/entrenador', label: 'Inicio', icon: <Home size={20} strokeWidth={2.25} /> },
  { href: '/entrenador/cuadrante', label: 'Cuadrante', icon: <CalendarClock size={20} strokeWidth={2.25} /> },
  { href: '/entrenador/puntual', label: 'Entreno extra', icon: <Zap size={20} strokeWidth={2.25} /> },
  { href: '/entrenador/mas', label: 'Más', icon: <Ellipsis size={20} strokeWidth={2.25} /> },
]

export default async function LayoutEntrenador({ children }: { children: React.ReactNode }) {
  const club = await obtenerClubActual()
  const usuarioId = await obtenerUsuarioActual()

  if (!usuarioId) redirect('/login')

  const identidad = await obtenerIdentidad(usuarioId)

  if (puede(identidad, 'gestionarDeportivo')) redirect('/admin')
  if (!puede(identidad, 'accederEntrenador') && puede(identidad, 'accederDeportista')) redirect('/deportista')
  // Bugfix #653: tutor, secretaría, responsable de material… sin
  // accederEntrenador ni accederDeportista entraban igualmente. `/` los lleva
  // a su área (rutaInicial()), o a /sin-acceso si no tienen ninguna.
  if (!identidad || !puede(identidad, 'accederEntrenador')) redirect('/')

  return (
    <AppLayout
      club={club}
      usuario={usuarioCabecera(identidad, '/entrenador/cuenta')}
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
      sidebar={<AdminSidebar items={ENLACES} />}
      tabsMobile={TABS_MOBILE}
    >
      {/* Feature #799: análisis del rival en los detalles de partido. */}
      <ProveedorAnalisisRival cargar={obtenerAnalisisRivalAction} cargarJornada={obtenerResultadosJornadaAction}>{children}</ProveedorAnalisisRival>
    </AppLayout>
  )
}
