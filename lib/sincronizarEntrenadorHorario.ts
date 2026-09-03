import { useCallback, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'

export type DecisionCambioEntrenador =
  | { aplicar: true; deshacerReasignacion: boolean }
  | { aplicar: false }

export type ConflictoCambioEntrenador = {
  nombreActual: string
}

/**
 * Hook de estado para el aviso de "sesión de hoy ya reasignada" (issue
 * #79). Antes de guardar un cambio de entrenador habitual,
 * `pedirDecision()` comprueba (RPC comprobar_reasignacion_sesion_planificada_hoy)
 * si la sesión de hoy de ese horario ya está reasignada manualmente a un
 * tercero distinto del candidato. Si no hay conflicto, resuelve al
 * instante sin mostrar nada. Si lo hay, expone `conflicto` (con el nombre
 * de quien la lleva ahora) para que el componente muestre un modal de tres
 * opciones — nunca un `confirm()` encadenado — y `decidir()` resuelve la
 * promesa pendiente con la elección del admin.
 *
 * La comprobación se hace ANTES de guardar `horarios_recurrentes`
 * (`p_nuevo_entrenador_habitual_id` va como parámetro explícito, no se lee
 * de la tabla) precisamente para que "Cancelar" no deje nada guardado.
 */
export function useDecisionCambioEntrenador() {
  const [conflicto, setConflicto] = useState<ConflictoCambioEntrenador | null>(null)
  const resolverRef = useRef<((decision: DecisionCambioEntrenador) => void) | null>(null)

  const pedirDecision = useCallback(
    (supabase: SupabaseClient, horarioId: string, nuevoEntrenadorId: string): Promise<DecisionCambioEntrenador> => {
      return new Promise((resolve) => {
        supabase
          .rpc('comprobar_reasignacion_sesion_planificada_hoy', {
            p_horario_id: horarioId,
            p_nuevo_entrenador_habitual_id: nuevoEntrenadorId,
          })
          .then(({ data: reasignaciones }) => {
            if (!reasignaciones || reasignaciones.length === 0) {
              resolve({ aplicar: true, deshacerReasignacion: false })
              return
            }
            setConflicto({ nombreActual: reasignaciones[0].entrenador_real_nombre })
            resolverRef.current = (decision) => {
              setConflicto(null)
              resolverRef.current = null
              resolve(decision)
            }
          })
      })
    },
    []
  )

  const decidir = useCallback((decision: DecisionCambioEntrenador) => {
    resolverRef.current?.(decision)
  }, [])

  return { conflicto, pedirDecision, decidir }
}

/**
 * Tras guardar el cambio de entrenador habitual (solo si `pedirDecision()`
 * resolvió `aplicar: true`), sincroniza la sesión de HOY de ese horario si
 * ya se había materializado y no ha arrancado todavía (bug #71). Cuando de
 * verdad sustituye a un entrenador ya reasignado, avisa por email al que
 * pierde la sesión de hoy.
 */
export async function sincronizarEntrenadorSesionDeHoy(
  supabase: SupabaseClient,
  horarioId: string,
  deshacerReasignacion: boolean
) {
  const { data: cambios } = await supabase.rpc('sincronizar_entrenador_sesion_planificada_hoy', {
    p_horario_id: horarioId,
    p_deshacer_reasignacion: deshacerReasignacion,
  })

  for (const cambio of cambios ?? []) {
    fetch('/api/notificar-cambio-entrenador-sesion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entrenadorAnteriorId: cambio.entrenador_anterior_id,
        entrenadorNuevoNombre: cambio.entrenador_nuevo_nombre,
        equipoNombre: cambio.equipo_nombre,
        pabellonNombre: cambio.pabellon_nombre,
        canchaNombre: cambio.cancha_nombre,
        fechaHora: cambio.fecha_hora,
      }),
    }).catch(() => {})
  }
}
