'use client'

import { ReactNode, useCallback, useMemo } from 'react'
import ProveedorAnalisisRival from '@/components/partidos/ProveedorAnalisisRival'
import { analisisRivalWebPublica } from '@/lib/webPublica/analisisRivalWebPublica'
import { resultadosJornadaWebPublica } from '@/lib/webPublica/resultadosJornadaWebPublica'
import { ultimosResultadosEquipoWebPublica } from '@/lib/webPublica/ultimosResultadosEquipoWebPublica'
import type { DatosWebPublica } from '@/lib/webPublica/formato'

/** Feature #799: `ProveedorAnalisisRival` de la web pública — calcula sobre `datos.json`, sin Server Actions (feature #868: también los resultados de la jornada). */
export default function ProveedorAnalisisRivalWebPublica({ datos, children }: { datos: DatosWebPublica; children: ReactNode }) {
  const cargar = useCallback(async (partidoId: string) => analisisRivalWebPublica(datos, partidoId), [datos])
  const cargarJornada = useCallback(async (partidoId: string) => resultadosJornadaWebPublica(datos, partidoId), [datos])
  // Feature #1066: nuestro equipo abre sus últimos resultados (no hay página de equipo en la web pública).
  const equipo = useMemo(() => ({ ultimosResultados: (equipoId: string) => ultimosResultadosEquipoWebPublica(datos, equipoId) }), [datos])
  return (
    <ProveedorAnalisisRival cargar={cargar} cargarJornada={cargarJornada} equipo={equipo}>
      {children}
    </ProveedorAnalisisRival>
  )
}
