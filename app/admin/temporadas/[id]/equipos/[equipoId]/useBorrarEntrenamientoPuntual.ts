'use client'

import { useState } from 'react'
import { useConfirmacion } from '@/components/ui/ModalConfirmacion'
import { borrarEntrenamientoPuntual } from './actions'

/**
 * Confirmar y borrar un entrenamiento puntual, avisando de lo que se pierde
 * con él (balones perdidos e incidencias abiertas). Lo comparten
 * `FilaEntrenamientoPuntual` y el `BotonBorrarPuntual` del cuadrante
 * (techdebt #908).
 */
export function useBorrarEntrenamientoPuntual(sesionId: string, balonesPerdidos: number, incidenciasAbiertas: number) {
  const [error, setError] = useState<string | null>(null)
  const [procesando, setProcesando] = useState(false)
  const { confirmar, modal: modalConfirmacion } = useConfirmacion()

  async function borrar() {
    let mensaje = '¿Borrar este entrenamiento puntual?'
    if (balonesPerdidos > 0 || incidenciasAbiertas > 0) {
      const partes: string[] = []
      if (balonesPerdidos > 0) partes.push(`${balonesPerdidos} balón(es) perdido(s) registrado(s)`)
      if (incidenciasAbiertas > 0) partes.push(`${incidenciasAbiertas} incidencia(s) abierta(s)`)
      mensaje = `Este entrenamiento tiene ${partes.join(' y ')}. Al borrarlo se perderá también ese historial. ¿Borrar de todas formas?`
    }
    if (!(await confirmar({ mensaje, accion: 'Borrar' }))) return

    setProcesando(true)
    setError(null)

    const resultado = await borrarEntrenamientoPuntual(sesionId)

    setProcesando(false)

    if (!resultado.ok) {
      setError(resultado.error)
    }
  }

  return { borrar, procesando, error, modalConfirmacion }
}
