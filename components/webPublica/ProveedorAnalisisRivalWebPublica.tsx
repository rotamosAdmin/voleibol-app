'use client'

import { ReactNode, useCallback } from 'react'
import ProveedorAnalisisRival from '@/components/partidos/ProveedorAnalisisRival'
import { analisisRivalWebPublica } from '@/lib/webPublica/analisisRivalWebPublica'
import { resultadosJornadaWebPublica } from '@/lib/webPublica/resultadosJornadaWebPublica'
import type { DatosWebPublica } from '@/lib/webPublica/formato'

/** Feature #799: `ProveedorAnalisisRival` de la web pública — calcula sobre `datos.json`, sin Server Actions (feature #868: también los resultados de la jornada). */
export default function ProveedorAnalisisRivalWebPublica({ datos, children }: { datos: DatosWebPublica; children: ReactNode }) {
  const cargar = useCallback(async (partidoId: string) => analisisRivalWebPublica(datos, partidoId), [datos])
  const cargarJornada = useCallback(async (partidoId: string) => resultadosJornadaWebPublica(datos, partidoId), [datos])
  return (
    <ProveedorAnalisisRival cargar={cargar} cargarJornada={cargarJornada}>
      {children}
    </ProveedorAnalisisRival>
  )
}
