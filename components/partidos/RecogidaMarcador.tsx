'use client'

import { useEffect } from 'react'
import { useMarcador } from './ProveedorMarcador'

const MAXIMO_PARTIDOS = 50

/**
 * Feature #1110: en una lista de partidos, pone al día los que se estaban
 * anotando en el marcador en directo al pintarla y al volver a la pantalla. Si
 * alguno ha terminado, el servidor la recarga con su resultado provisional. No
 * pinta nada y, sin partidos en juego, no pregunta.
 */
export default function RecogidaMarcador({ partidos }: { partidos: { id: string; marcadorPendiente?: boolean }[] }) {
  const recoger = useMarcador()?.recoger
  const pendientes = partidos
    .filter((p) => p.marcadorPendiente)
    .slice(0, MAXIMO_PARTIDOS)
    .map((p) => p.id)
    .join(',')

  useEffect(() => {
    if (!recoger || !pendientes) return
    const actualizar = () => {
      // Sin respuesta se queda como estaba: lo recogerá la próxima visita o la tarea programada.
      if (document.visibilityState === 'visible') void recoger(pendientes.split(',')).catch(() => {})
    }
    actualizar()
    document.addEventListener('visibilitychange', actualizar)
    return () => document.removeEventListener('visibilitychange', actualizar)
  }, [recoger, pendientes])

  return null
}
