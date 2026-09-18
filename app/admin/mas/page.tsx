import Link from 'next/link'
import { CalendarDays, MapPin, ArrowRight, BarChart3, TriangleAlert, Inbox, ChevronRight } from 'lucide-react'
import PageHeader from '@/components/ui/PageHeader'
import FilaCerrarSesionMas from './FilaCerrarSesionMas'

// Solo los módulos reales de la app (mockup F056_Admin_Mobile_More.png
// incluye además Configuración/Documentación/Comunicaciones/Material/
// Instalaciones/Ayuda, sin tabla ni funcionalidad detrás — delimitado como
// fuera de alcance en el análisis #320). Inicio/Personas/Equipos ya viven
// en el propio BottomNav, así que no se repiten aquí.
const ENLACES = [
  {
    href: '/admin/operaciones',
    titulo: 'Operaciones',
    descripcion: 'Bandeja central de incidencias, tareas, alertas y solicitudes',
    icon: <Inbox size={20} strokeWidth={1.75} />,
  },
  {
    href: '/admin/temporadas',
    titulo: 'Temporadas',
    descripcion: 'Gestiona las temporadas del club',
    icon: <CalendarDays size={20} strokeWidth={1.75} />,
  },
  {
    href: '/admin/pabellones',
    titulo: 'Pabellones y canchas',
    descripcion: 'Espacios donde se entrena y se juega',
    icon: <MapPin size={20} strokeWidth={1.75} />,
  },
  {
    href: '/admin/cuadrante',
    titulo: 'Cuadrante',
    descripcion: 'Consulta el cuadrante semanal de entrenamientos',
    icon: <CalendarDays size={20} strokeWidth={1.75} />,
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
  },
  {
    href: '/admin/incidencias',
    titulo: 'Incidencias',
    descripcion: 'Gestiona las incidencias reportadas',
    icon: <TriangleAlert size={20} strokeWidth={1.75} />,
  },
]

/**
 * Pantalla "Más" de Administración en móvil — issue #321, mockup
 * `F056_Admin_Mobile_More.png`. Reúne el resto de accesos del sidebar que
 * no caben en las 4 columnas del `BottomNav` (Inicio/Personas/Equipos ya
 * están ahí). Sin componente canónico propio: es la primera pantalla
 * "Más" de la app — la fila icono+título+descripción+`ChevronRight`
 * reproduce la anatomía exacta del mockup.
 */
export default function PaginaMas() {
  return (
    <div className="space-y-6">
      <PageHeader titulo="Más" subtitulo="Accede a las herramientas y opciones de la aplicación" />

      <div className="flex flex-col gap-2">
        {ENLACES.map((enlace) => (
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

        <FilaCerrarSesionMas />
      </div>
    </div>
  )
}
