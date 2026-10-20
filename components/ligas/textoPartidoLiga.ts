import { formatearDetalleSets } from '@/lib/formatearDetalleSets'
import type { SetLiga } from '@/lib/ligas/resultadoPartidoLiga'

/** Parciales por set («25-20, 18-25, 15-12») desde el local, o `null` sin sets. */
export function textoParcialesLiga(sets: readonly SetLiga[]): string | null {
  return formatearDetalleSets(sets.map((s) => ({ favor: s.local, contra: s.visitante })))
}
