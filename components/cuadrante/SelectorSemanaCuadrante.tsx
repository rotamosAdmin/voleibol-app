'use client'

import { useRouter } from 'next/navigation'
import WeekSelector from '@/components/ui/WeekSelector'

type SelectorSemanaCuadranteProps = {
  rangoTexto: string
  hrefAnterior: string
  hrefSiguiente: string
  hrefHoy: string
}

/**
 * Conecta WeekSelector (controlado por callbacks) con la navegación por
 * `?inicio=` de las páginas de cuadrante (Server Components) — toda la
 * aritmética de fechas se calcula en el servidor, este componente solo
 * navega a la URL ya resuelta. Compartido por app/entrenador/cuadrante y
 * app/admin/cuadrante (issue #203).
 */
export default function SelectorSemanaCuadrante({
  rangoTexto,
  hrefAnterior,
  hrefSiguiente,
  hrefHoy,
}: SelectorSemanaCuadranteProps) {
  const router = useRouter()

  return (
    <WeekSelector
      rangoTexto={rangoTexto}
      onAnterior={() => router.push(hrefAnterior)}
      onSiguiente={() => router.push(hrefSiguiente)}
      onHoy={() => router.push(hrefHoy)}
    />
  )
}
