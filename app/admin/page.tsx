import { ReactNode } from 'react'
import { CalendarDays, LayoutDashboard, Moon, Sun, Sunrise } from 'lucide-react'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad } from '@/lib/auth/roles'
import { horaAhoraEnZonaClub } from '@/lib/zonaHoraria'
import { saludoPorHora, type FranjaHoraria } from '@/lib/saludoPorHora'
import EmptyState from '@/components/ui/EmptyState'

// Icono ya renderizado por franja (mismo criterio que AdminSidebar/BottomNav:
// evita pasar la referencia al componente Lucide de un lado a otro).
const ICONO_POR_FRANJA: Record<FranjaHoraria, ReactNode> = {
  dia: <Sunrise size={28} strokeWidth={1.75} className="text-club" />,
  tarde: <Sun size={28} strokeWidth={1.75} className="text-club" />,
  noche: <Moon size={28} strokeWidth={1.75} className="text-club" />,
}

// Mismo patrón (toLocaleDateString + capitalización manual) que ya usan
// app/entrenador/page.tsx, app/entrenador/partido/page.tsx,
// app/admin/temporadas/[id]/page.tsx, TemporadasExplorer.tsx y
// FichaDeportista.tsx — no se extrae aquí un helper compartido porque
// tocaría esos 5 sitios, fuera del alcance de la issue #378.
function fechaHoyLarga(): string {
  const texto = new Date().toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Madrid',
  })
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

export default async function PaginaResumen() {
  const usuarioId = await obtenerUsuarioActual()
  const identidad = usuarioId ? await obtenerIdentidad(usuarioId) : null

  const { texto: saludo, franja } = saludoPorHora(horaAhoraEnZonaClub())

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4 pb-6">
        <div className="flex items-start gap-3">
          {ICONO_POR_FRANJA[franja]}
          <div>
            <h1 className="font-body text-2xl font-bold text-ink">
              {saludo}
              {identidad?.nombre ? `, ${identidad.nombre}` : ''}
            </h1>
            <p className="mt-1 font-body text-sm text-text-secondary">Aquí tienes un resumen de la actividad del club.</p>
          </div>
        </div>
        <div className="flex items-center gap-2 font-body text-sm font-medium text-ink">
          <CalendarDays size={20} strokeWidth={1.75} className="text-club" />
          {fechaHoyLarga()}
        </div>
      </div>

      {/* Issue #378: solo la estructura (cabecera + hueco de contenido).
          Los widgets del mockup (KPIs, "Hoy en el club", paneles laterales,
          accesos rápidos) llegan en sub-issues posteriores. */}
      <EmptyState
        icono={<LayoutDashboard size={48} className="text-club" />}
        titulo="Resumen en construcción"
        descripcion="Los indicadores y accesos de esta pantalla llegarán en próximas actualizaciones."
      />
    </div>
  )
}
