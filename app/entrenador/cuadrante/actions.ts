'use server'

import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { notificarConflictoResuelto, notificarHuecoLiberado, notificarHuecoOcupado } from '@/lib/notificarIncidencia'

export type ResultadoCuadrante = { ok: true } | { ok: false; error: string }

export type ObjetivoCancelacion =
  | { modo: 'sesion'; sesionId: string }
  | { modo: 'ocurrencia'; horarioId: string; fecha: string }

export type ContextoEmailCuadrante = {
  equipoNombre: string
  pabellonNombre: string | null
  canchaNombre: string | null
  fechaHora: string
  duracionMinutos: number | null
}

export async function cancelarCuadrante(
  objetivo: ObjetivoCancelacion,
  motivo: string,
  contexto: ContextoEmailCuadrante
): Promise<ResultadoCuadrante> {
  const supabase = await crearClienteSupabaseServidor()

  const { data: incidenciasResueltas, error } =
    objetivo.modo === 'sesion'
      ? await supabase.rpc('cancelar_entrenamiento', { p_sesion_id: objetivo.sesionId, p_motivo: motivo })
      : await supabase.rpc('cancelar_ocurrencia_horario', {
          p_horario_id: objetivo.horarioId,
          p_fecha: objetivo.fecha,
          p_motivo: motivo,
        })

  if (error) return { ok: false, error: 'No se ha podido cancelar: ' + error.message }

  // Si al cancelar se ha resuelto algún conflicto de horario, avisa al
  // gestor de material de que ya no hace falta que se preocupe por ello
  // (solo aplica al modo 'sesion' — cancelar_ocurrencia_horario no
  // devuelve incidencias porque una ocurrencia futura sin materializar no
  // puede tener ninguna abierta todavía). Ya en el servidor, se llama
  // directamente a las funciones de lib/notificarIncidencia.ts en vez de
  // hacer fetch a sus rutas API.
  for (const fila of incidenciasResueltas ?? []) {
    notificarConflictoResuelto(fila.incidencia_id).catch(() => {})
  }

  // Avisa al resto de entrenadores de que ha quedado libre un hueco de
  // cancha — puramente informativo, quien quiera aprovecharlo tiene que
  // crear su propio entrenamiento puntual a mano (ver issue #4).
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (user) {
    notificarHuecoLiberado({ ...contexto, motivo, canceladoPorId: user.id }).catch(() => {})
  }

  return { ok: true }
}

export async function deshacerCancelacionCuadrante(
  objetivo: ObjetivoCancelacion,
  motivo: string,
  contexto: ContextoEmailCuadrante
): Promise<ResultadoCuadrante> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } =
    objetivo.modo === 'sesion'
      ? await supabase.rpc('deshacer_cancelacion_entrenamiento', { p_sesion_id: objetivo.sesionId, p_motivo: motivo })
      : await supabase.rpc('deshacer_cancelacion_ocurrencia', {
          p_horario_id: objetivo.horarioId,
          p_fecha: objetivo.fecha,
          p_motivo: motivo,
        })

  if (error) return { ok: false, error: 'No se ha podido deshacer: ' + error.message }

  // Avisa al resto de entrenadores de que el hueco que se había dado por
  // libre ya no lo está — el entrenamiento finalmente sí se va a realizar.
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (user) {
    notificarHuecoOcupado({ ...contexto, motivo, deshechoPorId: user.id }).catch(() => {})
  }

  return { ok: true }
}
