'use client'

import { useState } from 'react'
import { marcarTiempoMuertoLiga, quitarTiempoMuertoLiga } from '@/app/arbitro/actions'
import { guardarLadoInvertido, leerLadoInvertido } from '@/lib/ligas/ladoMarcador'
import { tiemposMuertosDe, type EquipoLiga, type TiempoMuertoLiga } from '@/lib/ligas/resultadoPartidoLiga'

/**
 * Lo que el marcador del set en curso añade al flujo del árbitro (feature
 * #1019): el cambio de lado (solo interfaz, recordado por partido en este
 * navegador) y los tiempos muertos de cada equipo, con la lista al día que
 * devuelve el servidor tras cada cambio. `cambiarTiempoMuerto` devuelve el
 * error que hay que mostrar, o `null`.
 */
export function useMarcadorArbitro(partidoId: string, iniciales: TiempoMuertoLiga[]) {
  const [invertido, setInvertido] = useState(() => leerLadoInvertido(partidoId))
  const [tiemposMuertos, setTiemposMuertos] = useState(iniciales)

  function invertirLados() {
    guardarLadoInvertido(partidoId, !invertido)
    setInvertido(!invertido)
  }

  /** Tiempos muertos de cada equipo en el set `set` (1 = primero). */
  function tiemposMuertosDelSet(set: number): Record<EquipoLiga, number> {
    return { local: tiemposMuertosDe(tiemposMuertos, set, 'local'), visitante: tiemposMuertosDe(tiemposMuertos, set, 'visitante') }
  }

  async function cambiarTiempoMuerto(set: number, equipo: EquipoLiga, accion: 'marcar' | 'quitar'): Promise<string | null> {
    const cambiar = accion === 'marcar' ? marcarTiempoMuertoLiga : quitarTiempoMuertoLiga
    const resultado = await cambiar(partidoId, set, equipo)
    if (!resultado.ok) return resultado.error
    setTiemposMuertos(resultado.tiemposMuertos)
    return null
  }

  return { invertido, invertirLados, tiemposMuertosDelSet, cambiarTiempoMuerto }
}
