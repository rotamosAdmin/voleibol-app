import { Clock, MapPin, ChevronRight } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import { etiquetaDe, claseTipoLiga, TIPOS_LIGA } from '@/lib/clasificacionEquipos'
import type { ProximoPartido } from '@/lib/resumen/obtenerProximosPartidos'
import { textoEnfrentamiento } from '@/lib/partidos/posicionEquipo'

type BloqueProximosPartidosProps = {
  partidos: ProximoPartido[]
  hrefVerTodos: string
}

/**
 * Bloque "Próximos partidos" del Resumen de Administración — componente
 * contractual, ver docs/DESIGN.md §"Resumen (épica #377)", mockup
 * `public/components/proximos_partidos.png` (issue #382). Cabecera propia
 * (no `InfoBlock`), mismo criterio ligero que `BloqueHoyEnElClub`/
 * `BloqueOperacionesPendientes` (Inter sin mayúsculas). El mockup rotula el
 * badge de cada fila "Liga"/"Amistoso", una distinción que no existe en
 * `partidos` — por decisión explícita del usuario, el badge muestra el
 * `tipo_liga` real del equipo (Federado/ADS/Nacional/Adultos, catálogo
 * `TIPOS_LIGA`), reutilizando color (`claseTipoLiga`) tal cual se usa ya en
 * la ficha de equipo en vez de inventar un criterio nuevo. Sin límite propio
 * en el componente: solo pinta lo que le llega — `obtenerProximosPartidos`
 * ya acota a los dos siguientes.
 *
 * Cada fila enlaza a la semana del partido en el módulo Partidos
 * (`/admin/partidos?inicio={fecha}`, feature #755; antes, issue #385, a la
 * ficha de la temporada): ahí vive "Gestionar partido" (`ModalPartido`),
 * sin auto-abrir el detalle — decisión explícita del usuario. Sin `ChevronRight`:
 * el mockup no lo muestra en esta fila (a diferencia de
 * `BloqueOperacionesPendientes`).
 */
export default function BloqueProximosPartidos({ partidos, hrefVerTodos }: BloqueProximosPartidosProps) {
  return (
    <div className="rounded-lg border border-line bg-surface p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div className="flex items-center gap-3">
          <VolleyballIcon size={22} className="shrink-0 text-club" aria-hidden="true" />
          <h3 className="font-body text-base font-bold text-ink">Próximos partidos</h3>
        </div>
        {/* -my-3/min-h-11: área táctil ≥44px (issue #399) sin cambiar la
            altura de la fila de cabecera — el margen negativo compensa el
            padding vertical implícito de min-h-11 dentro de la fila
            `items-center`. */}
        <a
          href={hrefVerTodos}
          className="-my-3 flex min-h-11 items-center gap-1 font-body text-sm font-medium text-club hover:underline"
        >
          Ver todos
          <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
        </a>
      </div>

      {partidos.length === 0 ? (
        <EmptyState
          compacta
          icono={<VolleyballIcon size={32} className="text-club" />}
          titulo="Sin partidos programados"
          descripcion="No hay próximos partidos programados."
        />
      ) : (
        <div>
          {partidos.map((partido) => (
            <a
              key={partido.id}
              href={`/admin/partidos?inicio=${partido.fecha}`}
              className="flex items-center gap-3 border-b border-line py-3 last:border-b-0 hover:bg-marfil"
            >
              <div className="flex w-12 shrink-0 flex-col items-center rounded-lg border border-line px-1 py-1 font-body text-xs leading-tight">
                <span className="text-text-secondary">{partido.diaSemanaCorta}</span>
                <span className="text-base font-bold text-ink">{partido.diaNumero}</span>
                <span className="text-text-secondary">{partido.mesCorto}</span>
              </div>

              <div className="min-w-0 flex-1">
                <p className="truncate font-body text-sm font-semibold text-ink">
                  {textoEnfrentamiento(partido)}
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-body text-xs text-text-secondary">
                  <span className="flex items-center gap-1">
                    <Clock size={14} strokeWidth={2.5} aria-hidden="true" />
                    {partido.hora}
                  </span>
                  {partido.instalacion && (
                    <span className="flex items-center gap-1 truncate">
                      <MapPin size={14} strokeWidth={2.5} className="shrink-0" aria-hidden="true" />
                      {partido.instalacion}
                    </span>
                  )}
                </p>
              </div>

              <span className={`shrink-0 rounded-full px-3 py-1 font-body text-xs font-medium ${claseTipoLiga(partido.tipoLiga)}`}>
                {etiquetaDe(TIPOS_LIGA, partido.tipoLiga)}
              </span>
            </a>
          ))}
        </div>
      )}
    </div>
  )
}
