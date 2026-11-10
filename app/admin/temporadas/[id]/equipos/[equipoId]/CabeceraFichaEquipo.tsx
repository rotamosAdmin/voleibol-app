import Link from 'next/link'
import { TrendingUp, Users } from 'lucide-react'
import SegmentTabs from '@/components/ui/SegmentTabs'
import { TIPOS_LIGA, CATEGORIAS, GENEROS, etiquetaDe, claseTipoLiga } from '@/lib/clasificacionEquipos'

export type PestanaFichaEquipo = 'gestion' | 'evolucion'

export function pestanaDeFichaEquipo(valor: string | string[] | undefined): PestanaFichaEquipo {
  return valor === 'evolucion' ? 'evolucion' : 'gestion'
}

/**
 * Cabecera común de las dos pestañas de la ficha de un equipo de Admin
 * (feature #1066): «Gestión» (entrenadores, deportistas, horarios) y
 * «Evolución» (`?pestana=evolucion`, `SeccionInformacionEquipo`). Enlace de
 * vuelta, nombre con sus insignias y las pestañas como enlaces.
 */
export default function CabeceraFichaEquipo({
  temporadaId,
  equipo,
  pestana,
}: {
  temporadaId: string
  equipo: { id: string; nombre: string; tipo_liga: string; categoria: string; genero: string }
  pestana: PestanaFichaEquipo
}) {
  const base = `/admin/temporadas/${temporadaId}/equipos/${equipo.id}`
  return (
    <>
      <Link href={`/admin/temporadas/${temporadaId}/equipos`} className="text-xs text-text-secondary hover:underline">← Volver a equipos</Link>

      <div className="flex items-center gap-2 flex-wrap mt-2 mb-4">
        <h2 className="font-display uppercase tracking-wide font-semibold text-ink">{equipo.nombre}</h2>
        <span className={`text-xs rounded-md px-2 py-0.5 ${claseTipoLiga(equipo.tipo_liga)}`}>
          {etiquetaDe(TIPOS_LIGA, equipo.tipo_liga)}
        </span>
        <span className="text-xs bg-line/40 text-text-secondary rounded-md px-2 py-0.5">{etiquetaDe(CATEGORIAS, equipo.categoria)}</span>
        <span className="text-xs bg-line/40 text-text-secondary rounded-md px-2 py-0.5">{etiquetaDe(GENEROS, equipo.genero)}</span>
      </div>

      <div className="mb-6">
        <SegmentTabs
          variante="bloque"
          activa={pestana}
          opciones={[
            { id: 'gestion', etiqueta: 'Gestión', icono: <Users size={20} strokeWidth={1.75} />, href: base },
            { id: 'evolucion', etiqueta: 'Evolución', icono: <TrendingUp size={20} strokeWidth={1.75} />, href: `${base}?pestana=evolucion` },
          ]}
        />
      </div>
    </>
  )
}
