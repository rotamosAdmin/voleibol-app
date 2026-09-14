import { useCallback, useRef, useState } from 'react'

export type ConflictoEquipoHorario = {
  id: string
  dia_semana: number
  hora_inicio: string
  // Issue #261: entrenador habitual del horario con el que se propone
  // fusionar — se usa para detectar si hace falta resolver quién se queda
  // como responsable único antes de fusionar.
  entrenador_habitual_id: string | null
}

// Lo que devuelve el modal ModalFusionCanchas — sin cambios respecto a la
// issue #259.
export type DecisionFusionHorarios =
  | { decision: 'fusionar'; horarioParejaId: string }
  | { decision: 'independiente' }
  | { decision: 'cancelar' }

// Lo que resuelve pedirDecisionFusion() al llamante — issue #261: si se
// fusiona, ya incluye el entrenador único resuelto (igual al que ya tenía
// el llamante si no hacía falta preguntar).
export type ResultadoFusionHorarios =
  | { decision: 'fusionar'; horarioParejaId: string; entrenadorId: string }
  | { decision: 'independiente' }
  | { decision: 'cancelar' }

export type PropuestaFusionHorarios = {
  horarioParejaId: string
  diaSemana: number
  horaInicio: string
}

export type PropuestaEntrenadorFusion = {
  horarioParejaId: string
  entrenadorActualId: string
  entrenadorParejaId: string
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
 *
 * Issue #261: si se decide fusionar y los dos horarios tienen entrenador
 * habitual distinto, encadena automáticamente una segunda pregunta (quién
 * de los dos, o un tercero, se queda como responsable único) antes de
 * resolver la promesa — el llamante recibe siempre un único `entrenadorId`
 * ya decidido, sin tener que orquestar el segundo paso.
 */
export function useDecisionFusionHorarios() {
  const [propuesta, setPropuesta] = useState<PropuestaFusionHorarios | null>(null)
  const [propuestaEntrenador, setPropuestaEntrenador] = useState<PropuestaEntrenadorFusion | null>(null)
  const resolverRef = useRef<((decision: DecisionFusionHorarios) => void) | null>(null)
  const resolverEntrenadorRef = useRef<((entrenadorId: string | null) => void) | null>(null)

  const pedirDecisionFusion = useCallback(
    (conflictoEquipo: ConflictoEquipoHorario, entrenadorActualId: string): Promise<ResultadoFusionHorarios> => {
      return new Promise((resolve) => {
        setPropuesta({
          horarioParejaId: conflictoEquipo.id,
          diaSemana: conflictoEquipo.dia_semana,
          horaInicio: conflictoEquipo.hora_inicio,
        })
        resolverRef.current = async (decision) => {
          setPropuesta(null)
          resolverRef.current = null

          if (decision.decision !== 'fusionar') {
            resolve(decision)
            return
          }

          const entrenadorParejaId = conflictoEquipo.entrenador_habitual_id
          if (!entrenadorParejaId || entrenadorParejaId === entrenadorActualId) {
            resolve({ decision: 'fusionar', horarioParejaId: decision.horarioParejaId, entrenadorId: entrenadorActualId })
            return
          }

          const entrenadorResuelto = await new Promise<string | null>((resolveEntrenador) => {
            setPropuestaEntrenador({
              horarioParejaId: decision.horarioParejaId,
              entrenadorActualId,
              entrenadorParejaId,
            })
            resolverEntrenadorRef.current = (id) => {
              setPropuestaEntrenador(null)
              resolverEntrenadorRef.current = null
              resolveEntrenador(id)
            }
          })

          if (!entrenadorResuelto) {
            resolve({ decision: 'cancelar' })
            return
          }
          resolve({ decision: 'fusionar', horarioParejaId: decision.horarioParejaId, entrenadorId: entrenadorResuelto })
        }
      })
    },
    []
  )

  const decidirFusion = useCallback((decision: DecisionFusionHorarios) => {
    resolverRef.current?.(decision)
  }, [])

  const decidirEntrenadorFusion = useCallback((entrenadorId: string | null) => {
    resolverEntrenadorRef.current?.(entrenadorId)
  }, [])

  return { propuesta, pedirDecisionFusion, decidirFusion, propuestaEntrenador, decidirEntrenadorFusion }
}
