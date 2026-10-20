import { CalendarDays } from 'lucide-react'
import PageHeader from '@/components/ui/PageHeader'
import type { TemporadaResumen } from '@/lib/temporadas/datosTemporada'
import SelectorTemporada from './SelectorTemporada'
import MenuTemporada from './MenuTemporada'

/**
 * Cabecera de Temporadas (feature #749, mockup
 * `docs/mockups/seasons/Temporadas_Desktop.png`): `PageHeader` con
 * `CalendarDays`, título y subtítulo, y a la derecha el selector de
 * temporada y el menú `⋮`. No usa `AdminPageHeader`, que siempre lleva
 * buscador: el mockup no lo tiene.
 */
export default function CabeceraTemporadas({
  temporadas,
  seleccionada,
}: {
  temporadas: TemporadaResumen[]
  seleccionada: TemporadaResumen | null
}) {
  return (
    <PageHeader
      titulo="Temporadas"
      subtitulo="Configura la temporada y gestiona equipos y competiciones."
      icono={<CalendarDays size={40} className="text-club" aria-hidden="true" />}
      sinSeparador
      acciones={
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <SelectorTemporada temporadas={temporadas} seleccionadaId={seleccionada?.id ?? null} />
          <MenuTemporada seleccionada={seleccionada} />
        </div>
      }
    />
  )
}
