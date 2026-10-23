'use client'

import FiltrosPorFechas from '@/components/ui/FiltrosPorFechas'

type FiltrosReasignacionesProps = {
  desde: string
  hasta: string
  entrenador: string
  entrenadores: { id: string; nombre: string }[]
}

/** Filtros de `/admin/reasignaciones` (techdebt #408): Desde/Hasta y entrenador implicado, con `FiltrosPorFechas`. */
export default function FiltrosReasignaciones({ desde, hasta, entrenador, entrenadores }: FiltrosReasignacionesProps) {
  return (
    <FiltrosPorFechas
      ruta="/admin/reasignaciones"
      desde={desde}
      hasta={hasta}
      filtros={[
        {
          id: 'entrenador',
          etiqueta: 'Entrenador (implicado)',
          opciones: [{ value: '', label: 'Todos' }, ...entrenadores.map((en) => ({ value: en.id, label: en.nombre }))],
        },
      ]}
      valoresIniciales={{ entrenador }}
    />
  )
}
