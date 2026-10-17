import { useState } from 'react'
import type { OcupacionPartido } from './ocupacionPartido'
import type { Pabellon } from '@/lib/pabellonCancha'

export type ModoOcupacion = 'completo' | 'algunas'

/**
 * Estado del selector de dónde juega un partido local (feature #841): el
 * pabellón y, si tiene varias canchas, si ocupa el pabellón completo (por
 * defecto) o solo algunas canchas. `ocupacion()` es lo que se guarda;
 * `canchasAComprobar()`, las canchas cuyo conflicto de horario hay que mirar.
 */
export function useOcupacionPartido(pabellones: Pabellon[], inicial?: OcupacionPartido | null) {
  const [pabellonId, setPabellonId] = useState(inicial?.pabellonId ?? '')
  const [modo, setModo] = useState<ModoOcupacion>(inicial?.canchaIds ? 'algunas' : 'completo')
  const [canchaIds, setCanchaIds] = useState<string[]>(inicial?.canchaIds ?? [])

  const canchasDelPabellon = pabellones.find((p) => p.id === pabellonId)?.canchas ?? []

  function cambiarPabellon(nuevoPabellonId: string) {
    setPabellonId(nuevoPabellonId)
    setModo('completo')
    setCanchaIds([])
  }

  function alternarCancha(id: string) {
    setCanchaIds((actuales) => (actuales.includes(id) ? actuales.filter((c) => c !== id) : [...actuales, id]))
  }

  /** `null` mientras no haya pabellón o, en «algunas canchas», ninguna marcada. */
  function ocupacion(): OcupacionPartido | null {
    if (!pabellonId) return null
    if (modo === 'completo' || canchasDelPabellon.length <= 1) return { pabellonId, canchaIds: null }
    return canchaIds.length > 0 ? { pabellonId, canchaIds } : null
  }

  function canchasAComprobar(): string[] {
    const elegida = ocupacion()
    if (!elegida) return []
    return elegida.canchaIds ?? canchasDelPabellon.map((c) => c.id)
  }

  return { pabellonId, modo, canchaIds, cambiarPabellon, setModo, alternarCancha, ocupacion, canchasAComprobar }
}
