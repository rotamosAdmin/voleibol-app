import { ReactNode } from 'react'
import { LayoutGrid, Layers3, CalendarClock, Users, BarChart3 } from 'lucide-react'

type BloqueAccesosRapidosProps = {
  hrefTemporadas: string
  /** Sin él no se muestra la tarjeta de Personas (feature #603: el director técnico no entra ahí). */
  hrefPersonas?: string
  hrefCuadrante: string
  hrefEstadisticas: string
}

type AccesoRapidoClave = 'temporadas' | 'personas' | 'cuadrante' | 'estadisticas'

// Iconos reutilizados tal cual de app/admin/layout.tsx (AdminSidebar/BottomNav)
// y app/admin/mas/page.tsx en vez de inventar una segunda asociación
// icono-concepto para el mismo módulo — Temporadas (Layers3) y Cuadrante (CalendarClock) usan
// los mismos iconos que el menú (feature #853).
const FILAS: { clave: AccesoRapidoClave; titulo: string; descripcion: string; icono: ReactNode }[] = [
  { clave: 'temporadas', titulo: 'Temporadas', descripcion: 'Equipos y competiciones', icono: <Layers3 size={24} strokeWidth={1.75} /> },
  { clave: 'personas', titulo: 'Personas', descripcion: 'Entrenadores, deportistas y familias', icono: <Users size={24} strokeWidth={1.75} /> },
  { clave: 'cuadrante', titulo: 'Cuadrante', descripcion: 'Vista completa de entrenamientos', icono: <CalendarClock size={24} strokeWidth={1.75} /> },
  { clave: 'estadisticas', titulo: 'Estadísticas', descripcion: 'Material, incidencias y reportes', icono: <BarChart3 size={24} strokeWidth={1.75} /> },
]

/**
 * Bloque "Accesos rápidos" del Resumen de Administración — componente
 * contractual, ver docs/DESIGN.md §"Resumen (épica #377)", mockup
 * `public/components/accesosRapidos.png` (issue #384). Cabecera propia (no
 * `InfoBlock`), mismo criterio ligero que el resto de bloques de esta épica
 * (Inter sin mayúsculas). El mockup usa `Zap` en la cabecera, pero ese icono
 * está reservado en CLAUDE.md para "Entrenamiento puntual" — por decisión
 * explícita del usuario se sustituye por `LayoutGrid` (sin uso previo en la
 * app) en vez de crear una segunda asociación para el mismo icono. Cada
 * tarjeta es un único enlace (icono + título + descripción, sin
 * `ChevronRight`, así lo muestra el mockup) a un módulo ya existente — sin
 * datos de base de datos, es navegación estática. Aún no integrado en
 * `app/admin/page.tsx` — solo en `app/design-system` hasta la integración
 * (issue #385).
 */
export default function BloqueAccesosRapidos({
  hrefTemporadas,
  hrefPersonas,
  hrefCuadrante,
  hrefEstadisticas,
}: BloqueAccesosRapidosProps) {
  const hrefPorClave: Record<AccesoRapidoClave, string | undefined> = {
    temporadas: hrefTemporadas,
    personas: hrefPersonas,
    cuadrante: hrefCuadrante,
    estadisticas: hrefEstadisticas,
  }

  const filas = FILAS.filter((fila) => hrefPorClave[fila.clave])

  return (
    <div className="rounded-lg border border-line bg-surface p-4 md:p-6">
      <div className="flex items-center gap-3 pb-4">
        <LayoutGrid size={22} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
        <h3 className="font-body text-base font-bold text-ink">Accesos rápidos</h3>
      </div>

      <div className={`grid grid-cols-2 gap-3 ${filas.length === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
        {filas.map((fila) => (
          <a
            key={fila.clave}
            href={hrefPorClave[fila.clave]}
            className="flex items-center gap-3 rounded-lg bg-marfil p-4 hover:bg-line/40"
          >
            <span className="shrink-0 text-club" aria-hidden="true">
              {fila.icono}
            </span>
            <span className="min-w-0">
              <span className="block font-body text-sm font-semibold text-ink">{fila.titulo}</span>
              <span className="block font-body text-xs text-text-secondary">{fila.descripcion}</span>
            </span>
          </a>
        ))}
      </div>
    </div>
  )
}
