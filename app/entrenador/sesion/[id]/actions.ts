'use server'

import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { notificarConflictoResuelto, notificarHuecoLiberado, notificarHuecoOcupado } from '@/lib/notificarIncidencia'

export type ResultadoSesion = { ok: true } | { ok: false; error: string }

export type ContextoEmailSesion = {
  equipoNombre: string
  pabellonNombre: string | null
  canchaNombre: string | null
  fechaHora: string
  duracionMinutos: number | null
}

export async function actualizarBalonesRecibidos(
  sesionId: string,
  valor: number,
  marcarEnCurso: boolean
): Promise<ResultadoSesion> {
  const supabase = await crearClienteSupabaseServidor()

  const cambios: Record<string, number | string | boolean> = {
    balones_recibidos: valor,
    balones_recibidos_confirmado: true,
  }
  if (marcarEnCurso) cambios.estado = 'en_curso'

  const { error } = await supabase.from('sesiones').update(cambios).eq('id', sesionId)

  if (error) return { ok: false, error: 'No se ha podido guardar: ' + error.message }
  return { ok: true }
}

export async function actualizarBalonesPerdidos(
  sesionId: string,
  valor: number,
  marcarEnCurso: boolean
): Promise<ResultadoSesion> {
  const supabase = await crearClienteSupabaseServidor()

  const cambios: Record<string, number | string> = { balones_perdidos: valor }
  if (marcarEnCurso) cambios.estado = 'en_curso'

  const { error } = await supabase.from('sesiones').update(cambios).eq('id', sesionId)

  if (error) return { ok: false, error: 'No se ha podido guardar: ' + error.message }
  return { ok: true }
}

export async function reasignarSesion(
  sesionId: string,
  nuevoEntrenadorId: string | null
): Promise<ResultadoSesion> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } = await supabase.rpc('reasignar_sesion', {
    p_sesion_id: sesionId,
    p_nuevo_entrenador_id: nuevoEntrenadorId,
  })

  if (error) return { ok: false, error: 'No se ha podido reasignar: ' + error.message }
  return { ok: true }
}

export async function guardarNotaHorario(sesionId: string, nota: string): Promise<ResultadoSesion> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } = await supabase
    .from('sesiones')
    .update({ nota_horario_real: nota.trim() || null })
    .eq('id', sesionId)

  if (error) return { ok: false, error: 'No se ha podido guardar la nota: ' + error.message }
  return { ok: true }
}

export async function cancelarEntrenamientoSesion(
  sesionId: string,
  motivo: string,
  contexto: ContextoEmailSesion
): Promise<ResultadoSesion> {
  const supabase = await crearClienteSupabaseServidor()

  const { data: incidenciasResueltas, error } = await supabase.rpc('cancelar_entrenamiento', {
    p_sesion_id: sesionId,
    p_motivo: motivo,
  })

  if (error) return { ok: false, error: 'No se ha podido cancelar: ' + error.message }

  // Si al cancelar se ha resuelto algún conflicto de horario (el propio o
  // el de otra sesión que colisionaba con esta), avisa al gestor de
  // material de que ya no hace falta que se preocupe por ello.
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

export async function deshacerCancelacionSesion(
  sesionId: string,
  motivo: string,
  contexto: ContextoEmailSesion
): Promise<ResultadoSesion> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } = await supabase.rpc('deshacer_cancelacion_entrenamiento', {
    p_sesion_id: sesionId,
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

export async function finalizarSesion(sesionId: string): Promise<ResultadoSesion> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } = await supabase.from('sesiones').update({ estado: 'finalizada' }).eq('id', sesionId)

  if (error) return { ok: false, error: 'No se ha podido finalizar: ' + error.message }
  return { ok: true }
}
