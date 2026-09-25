import { ReactNode } from 'react'
import { LayoutGrid, CalendarDays, Trophy, MapPin, ChevronRight } from 'lucide-react'

type AccesosRapidosCardProps = {
  hrefCalendario: string
  hrefClasificacion: string
  hrefPabellonesCanchas: string
}

type AccesoRapidoClave = 'calendario' | 'clasificacion' | 'pabellonesCanchas'

// Iconos reutilizados tal cual: CalendarDays/Trophy ya identifican estos
// mismos conceptos en el resto del dashboard (CalendarioPartidosCard,
// ClasificacionCard), MapPin es el mismo que "Pabellones y canchas" en
// AdminSidebar/BottomNav (app/admin/layout.tsx) — ninguna asociación nueva.
const FILAS: { clave: AccesoRapidoClave; titulo: string; descripcion: string; icono: ReactNode }[] = [
  { clave: 'calendario', titulo: 'Calendario', descripcion: 'Partidos y entrenamientos', icono: <CalendarDays size={24} strokeWidth={1.75} /> },
  { clave: 'clasificacion', titulo: 'Clasificación', descripcion: 'Posición y puntos', icono: <Trophy size={24} strokeWidth={1.75} /> },
  { clave: 'pabellonesCanchas', titulo: 'Pabellones y canchas', descripcion: 'Instalaciones y horarios', icono: <MapPin size={24} strokeWidth={1.75} /> },
]

/**
 * Bloque "Accesos rápidos" del Dashboard del Jugador — componente
 * contractual, ver docs/DESIGN.md §"Deportista (épica #430)", mockup
 * `public/components/accesosRapìdosPlayer.png` (issue #445). El mockup usa
 * `Zap` en la cabecera, pero ese icono está reservado en CLAUDE.md para
 * "Entrenamiento puntual" — mismo criterio ya fijado en el bloque
 * equivalente de Admin (`components/resumen/BloqueAccesosRapidos.tsx`,
 * issue #384): se sustituye por `LayoutGrid`, no se introduce una segunda
 * alternativa para el mismo conflicto de icono.
 *
 * Cada tarjeta es un único enlace (icono + título + descripción +
 * `ChevronRight`, así lo muestra el mockup — a diferencia del bloque de
 * Admin, que no lo lleva) a una pantalla ya existente o prevista — sin
 * datos de base de datos, es navegación estática. Aún no integrado en
 * `app/deportista/page.tsx` — solo en `app/design-system` hasta la
 * integración del layout completo (issue #433).
 */
export default function AccesosRapidosCard({
  hrefCalendario,
  hrefClasificacion,
  hrefPabellonesCanchas,
}: AccesosRapidosCardProps) {
  const hrefPorClave: Record<AccesoRapidoClave, string> = {
    calendario: hrefCalendario,
    clasificacion: hrefClasificacion,
    pabellonesCanchas: hrefPabellonesCanchas,
  }

  return (
    <div className="rounded-lg border border-line bg-surface p-4 md:p-6">
      <div className="flex items-center gap-3 pb-4">
        <LayoutGrid size={22} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
        <h3 className="font-body text-base font-bold text-ink">Accesos rápidos</h3>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {FILAS.map((fila) => (
          <a
            key={fila.clave}
            href={hrefPorClave[fila.clave]}
            className="flex items-center gap-3 rounded-lg bg-marfil p-4 hover:bg-line/40"
          >
            <span className="shrink-0 text-club" aria-hidden="true">
              {fila.icono}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-body text-sm font-semibold text-ink">{fila.titulo}</span>
              <span className="block font-body text-xs text-text-secondary">{fila.descripcion}</span>
            </span>
            <ChevronRight size={18} strokeWidth={1.75} className="shrink-0 text-text-secondary" aria-hidden="true" />
          </a>
        ))}
      </div>
    </div>
  )
}
