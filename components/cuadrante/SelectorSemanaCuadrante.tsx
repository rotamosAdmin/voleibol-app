'use client'

import { useRouter } from 'next/navigation'
import WeekSelector from '@/components/ui/WeekSelector'

type SelectorSemanaCuadranteProps = {
  rangoTexto: string
  hrefAnterior: string
  hrefSiguiente: string
  hrefHoy: string
  /** Feature #632 (pantalla de Partidos, navegación por meses): ver `WeekSelector#unidad`. */
  unidad?: 'Semana' | 'Mes'
  /** Feature #704 (Partidos): ver `WeekSelector#variante`. Por defecto `completa`, como en Cuadrante. */
  variante?: 'completa' | 'campo'
  /** Feature #810 (navegación del periodo de Partidos en móvil): ver `WeekSelector#fluido`. */
  fluido?: boolean
}

/**
 * Conecta WeekSelector (controlado por callbacks) con la navegación por
 * `?inicio=` de las páginas de cuadrante (Server Components) — toda la
 * aritmética de fechas se calcula en el servidor, este componente solo
 * navega a la URL ya resuelta. Compartido por app/entrenador/cuadrante y
 * app/admin/cuadrante (issue #203), y por app/admin/partidos (feature #632).
 */
export default function SelectorSemanaCuadrante({
  rangoTexto,
  hrefAnterior,
  hrefSiguiente,
  hrefHoy,
  unidad,
  variante,
  fluido,
}: SelectorSemanaCuadranteProps) {
  const router = useRouter()

  return (
    <WeekSelector
      rangoTexto={rangoTexto}
      onAnterior={() => router.push(hrefAnterior)}
      onSiguiente={() => router.push(hrefSiguiente)}
      onHoy={() => router.push(hrefHoy)}
      unidad={unidad}
      variante={variante}
      fluido={fluido}
    />
  )
}
