import { useCallback, useRef, useState } from 'react'

export type ConflictoEquipoHorario = {
  id: string
  dia_semana: number
  hora_inicio: string
}

export type DecisionFusionHorarios =
  | { decision: 'fusionar'; horarioParejaId: string }
  | { decision: 'independiente' }
  | { decision: 'cancelar' }

export type PropuestaFusionHorarios = {
  horarioParejaId: string
  diaSemana: number
  horaInicio: string
}

/**
 * Hook de estado para la pregunta de fusión de canchas (issue #259): cuando
 * el equipo ya tiene otro horario planificado a la vez en otra cancha del
 * mismo pabellón (motivo 'equipo' de comprobar_conflicto_horario, issue
 * #164), en vez del `confirm()` de solo aviso de antes, se pregunta si se
 * quiere fusionar ambas pistas en un único entrenamiento.
 *
 * Solo se ofrece fusión cuando hay EXACTAMENTE un conflicto 'equipo': con
 * varios simultáneos la fusión sería ambigua (¿con cuál de las dos?), así
 * que ese caso mantiene el aviso de solo lectura de siempre (`confirm()`) y
 * no llama a este hook — cada pantalla decide cuál de los dos caminos toca,
 * igual que ya hacen con `seSolapanHorarios()` (duplicada a propósito en las
 * cuatro, no es este hook quien filtra el resultado de
 * `comprobarSolapamientoHorarios`).
 */
export function useDecisionFusionHorarios() {
  const [propuesta, setPropuesta] = useState<PropuestaFusionHorarios | null>(null)
  const resolverRef = useRef<((decision: DecisionFusionHorarios) => void) | null>(null)

  const pedirDecisionFusion = useCallback(
    (conflictoEquipo: ConflictoEquipoHorario): Promise<DecisionFusionHorarios> => {
      return new Promise((resolve) => {
        setPropuesta({
          horarioParejaId: conflictoEquipo.id,
          diaSemana: conflictoEquipo.dia_semana,
          horaInicio: conflictoEquipo.hora_inicio,
        })
        resolverRef.current = (decision) => {
          setPropuesta(null)
          resolverRef.current = null
          resolve(decision)
        }
      })
    },
    []
  )

  const decidirFusion = useCallback((decision: DecisionFusionHorarios) => {
    resolverRef.current?.(decision)
  }, [])

  return { propuesta, pedirDecisionFusion, decidirFusion }
}
