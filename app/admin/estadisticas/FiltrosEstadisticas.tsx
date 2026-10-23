'use client'

import FiltrosPorFechas from '@/components/ui/FiltrosPorFechas'

const FILTROS = [
  {
    id: 'tipo_liga',
    etiqueta: 'Tipo de liga',
    opciones: [
      { value: '', label: 'Todos' },
      { value: 'federado', label: 'Federado' },
      { value: 'ads', label: 'ADS' },
    ],
  },
] as const

type FiltrosEstadisticasProps = {
  desde: string
  hasta: string
  tipoLiga: string
}

/** Filtros de `/admin/estadisticas` (techdebt #408): Desde/Hasta y tipo de liga, con `FiltrosPorFechas`. */
export default function FiltrosEstadisticas({ desde, hasta, tipoLiga }: FiltrosEstadisticasProps) {
  return <FiltrosPorFechas ruta="/admin/estadisticas" desde={desde} hasta={hasta} filtros={FILTROS} valoresIniciales={{ tipo_liga: tipoLiga }} />
}
