import Link from 'next/link'
import { CalendarClock, MapPin, ArrowRight, BarChart3, Inbox, ChevronRight, FileText, Settings, Trophy, User } from 'lucide-react'
import PageHeader from '@/components/ui/PageHeader'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import FilaCerrarSesionMas from './FilaCerrarSesionMas'
import FilaPrivacidadMas from '@/components/ui/FilaPrivacidadMas'
import { exigirPermiso, puede, type Permiso } from '@/lib/auth/permisos'

// Solo los módulos reales de la app (mockup F056_Admin_Mobile_More.png
// incluye además Configuración/Documentación/Comunicaciones/Material/
// Instalaciones/Ayuda, sin tabla ni funcionalidad detrás — delimitado como
// fuera de alcance en el análisis #320). Inicio/Personas/Temporadas ya
// viven en el propio BottomNav (issue #362: Temporadas sustituye a
// Equipos, que deja de ser una sección propia de Administración), así que
// no se repiten aquí. Cada entrada lleva el permiso que hace falta para
// verla, igual que en app/admin/layout.tsx (feature #603: el director
// técnico ve Pabellones y Operaciones con su propio permiso).
const ENLACES: { href: string; titulo: string; descripcion: string; icon: React.ReactNode; permiso?: Permiso }[] = [
  {
    href: '/admin/operaciones',
    titulo: 'Operaciones',
    descripcion: 'Bandeja central de incidencias, tareas, alertas y solicitudes',
    icon: <Inbox size={20} strokeWidth={1.75} />,
    permiso: 'accederOperaciones',
  },
  {
    href: '/admin/pabellones',
    titulo: 'Pabellones y canchas',
    descripcion: 'Espacios donde se entrena y se juega',
    icon: <MapPin size={20} strokeWidth={1.75} />,
    permiso: 'verPabellones',
  },
  {
    href: '/admin/cuadrante',
    titulo: 'Cuadrante',
    descripcion: 'Consulta el cuadrante semanal de entrenamientos',
    icon: <CalendarClock size={20} strokeWidth={1.75} />,
  },
  {
    href: '/admin/partidos',
    titulo: 'Partidos',
    descripcion: 'Todos los partidos del club, por semana, mes o temporada',
    icon: <VolleyballIcon size={20} />,
  },
  {
    // Feature #828.
    href: '/admin/ligas',
    titulo: 'Torneos y Ligas',
    descripcion: 'Ligas organizadas por el club y sus ediciones por temporada',
    icon: <Trophy size={20} strokeWidth={1.75} />,
  },
  {
    href: '/admin/reasignaciones',
    titulo: 'Reasignaciones',
    descripcion: 'Historial de cambios de entrenador',
    icon: <ArrowRight size={20} strokeWidth={1.75} />,
  },
  {
    href: '/admin/estadisticas',
    titulo: 'Estadísticas',
    descripcion: 'Datos de actividad del club',
    icon: <BarChart3 size={20} strokeWidth={1.75} />,
    permiso: 'verEstadisticas',
  },
  {
    // Feature #670: el "Configuración" del mockup, ahora que existe el módulo.
    href: '/admin/ajustes',
    titulo: 'Ajustes',
    descripcion: 'Personaliza la configuración de tu club',
    icon: <Settings size={20} strokeWidth={1.75} />,
    permiso: 'gestionarClub',
  },
  {
    // Feature #723: la cuenta propia, también desde el avatar de la cabecera.
    href: '/admin/cuenta',
    titulo: 'Mi cuenta',
    descripcion: 'Tus datos de acceso: nombre, correo y contraseña',
    icon: <User size={20} strokeWidth={1.75} />,
  },
]

/**
 * Pantalla "Más" de Administración en móvil — issue #321, mockup
 * `F056_Admin_Mobile_More.png`. Reúne el resto de accesos del sidebar que
 * no caben en las 4 columnas del `BottomNav` (Inicio/Personas/Temporadas ya
 * están ahí, issue #362). Sin componente canónico propio: es la primera pantalla
 * "Más" de la app — la fila icono+título+descripción+`ChevronRight`
 * reproduce la anatomía exacta del mockup.
 */
export default async function PaginaMas() {
  const identidad = await exigirPermiso('gestionarDeportivo')
  const visibles = ENLACES.filter((enlace) => !enlace.permiso || puede(identidad, enlace.permiso))
  return (
    <div className="space-y-6">
      <PageHeader titulo="Más" subtitulo="Accede a las herramientas y opciones de la aplicación" />

      <div className="flex flex-col gap-2">
        {visibles.map((enlace) => (
          <Link
            key={enlace.href}
            href={enlace.href}
            className="flex items-center gap-3 rounded-lg border border-line bg-surface p-3 hover:bg-marfil"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-club/10 text-club">
              {enlace.icon}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-body text-sm font-semibold text-ink">{enlace.titulo}</span>
              <span className="block truncate font-body text-xs text-text-secondary">{enlace.descripcion}</span>
            </span>
            <ChevronRight size={18} className="shrink-0 text-club" aria-hidden="true" />
          </Link>
        ))}

        {/* Feature #863: la política se abre en una modal, no en otra página. */}
        <FilaPrivacidadMas icono={<FileText size={20} strokeWidth={1.75} />} />

        <FilaCerrarSesionMas />
      </div>
    </div>
  )
}
