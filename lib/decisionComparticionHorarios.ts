import { useCallback, useRef, useState } from 'react'

export type PropuestaComparticion = {
  horarioParejaId: string
  equipoNombre: string
  diaSemana: number
  horaInicio: string
}

/**
 * Feature #827: pregunta si dos equipos entrenan juntos, cuando el horario
 * que se guarda coincide exactamente con el de otro equipo en la misma
 * cancha (`parejaCompartible`). Mismo patrón de promesa que
 * `useDecisionFusionHorarios` (issue #259): el llamante espera la respuesta
 * del modal (`ModalCompartirEntrenamiento`) dentro de su propio guardado.
 * `true` = compartir; `false` = cancelar el guardado.
 */
export function useDecisionComparticion() {
  const [propuesta, setPropuesta] = useState<PropuestaComparticion | null>(null)
  const resolverRef = useRef<((compartir: boolean) => void) | null>(null)

  const pedirDecisionComparticion = useCallback((nueva: PropuestaComparticion): Promise<boolean> => {
    return new Promise((resolve) => {
      setPropuesta(nueva)
      resolverRef.current = (compartir) => {
        setPropuesta(null)
        resolverRef.current = null
        resolve(compartir)
      }
    })
  }, [])

  const decidirComparticion = useCallback((compartir: boolean) => {
    resolverRef.current?.(compartir)
  }, [])

  return { propuestaComparticion: propuesta, pedirDecisionComparticion, decidirComparticion }
}
