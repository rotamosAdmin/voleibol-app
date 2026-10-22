import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import InfoBlock from '@/components/ui/InfoBlock'
import EmptyState from '@/components/ui/EmptyState'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import type { DatosFichaDeportista } from './modeloFichaDeportista'

type Props = {
  equiposActivos: DatosFichaDeportista['equiposActivos']
  enlazarEquipos: boolean
  botonAsignar: { label: string; onClick: () => void } | undefined
}

export default function PestanaEquiposDeportista({ equiposActivos, enlazarEquipos, botonAsignar }: Props) {
  return (
    <InfoBlock icono={<VolleyballIcon size={18} />} titulo="Equipos con alta activa">
      {equiposActivos.length === 0 ? (
        <EmptyState
          compacta
          icono={<VolleyballIcon size={32} className="text-club" />}
          titulo="Sin equipos asignados"
          descripcion="Este deportista no tiene alta activa en ningún equipo."
          primario={botonAsignar}
        />
      ) : (
        <div className="flex flex-col gap-2">
          {equiposActivos.map((equipo) =>
            enlazarEquipos ? (
              <Link
                key={equipo.id}
                href={`/admin/temporadas/${equipo.temporadaId}/equipos/${equipo.id}`}
                className="flex items-center justify-between gap-2 rounded-lg bg-info/10 px-3 py-2 font-body text-sm text-info hover:bg-info/20"
              >
                <span className="flex items-center gap-2">
                  <VolleyballIcon size={18} className="shrink-0" />
                  {equipo.nombre}
                </span>
                <ChevronRight size={16} className="shrink-0" aria-hidden="true" />
              </Link>
            ) : (
              <div key={equipo.id} className="flex items-center gap-2 rounded-lg bg-info/10 px-3 py-2 font-body text-sm text-info">
                <VolleyballIcon size={18} className="shrink-0" />
                {equipo.nombre}
              </div>
            )
          )}
        </div>
      )}
    </InfoBlock>
  )
}
