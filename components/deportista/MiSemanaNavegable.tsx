'use client'

import { useRouter } from 'next/navigation'
import MiSemanaCard from './MiSemanaCard'
import type { DiaMiSemana } from '@/lib/deportista/obtenerMiSemanaDeportista'

type MiSemanaNavegableProps = {
  dias: DiaMiSemana[]
  rangoTexto: string
  hrefAnterior: string
  hrefSiguiente: string
  /** Feature #580: se pasan tal cual a `MiSemanaCard` (vista Familia). */
  titulo?: string
  deportistaId?: string
}

/**
 * Adapta `MiSemanaCard` (callbacks `onSemanaAnterior`/`onSemanaSiguiente`,
 * issue #439) a la navegación por `?semana=` de `app/deportista/page.tsx`
 * (issue #433) — mismo patrón de re-render en el servidor que ya usa
 * `/deportista/calendario` con `?inicio=`, solo que aquí hace falta un
 * componente cliente porque `MiSemanaCard` espera funciones, no `href`.
 * `MiSemanaCard` no se modifica.
 */
export default function MiSemanaNavegable({
  dias,
  rangoTexto,
  hrefAnterior,
  hrefSiguiente,
  titulo,
  deportistaId,
}: MiSemanaNavegableProps) {
  const router = useRouter()

  return (
    <MiSemanaCard
      dias={dias}
      rangoTexto={rangoTexto}
      onSemanaAnterior={() => router.push(hrefAnterior)}
      onSemanaSiguiente={() => router.push(hrefSiguiente)}
      titulo={titulo}
      deportistaId={deportistaId}
    />
  )
}
