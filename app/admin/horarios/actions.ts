'use server'

import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { notificarConflictoResuelto } from '@/lib/notificarIncidencia'

export type ResultadoHorarios = { ok: true } | { ok: false; error: string }

type DatosHorario = {
  equipoId: string
  canchaId: string
  diaSemana: number
  horaInicio: string
  entrenadorId: string
}

export async function crearHorario(datos: DatosHorario): Promise<ResultadoHorarios> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } = await supabase.from('horarios_recurrentes').insert({
    equipo_id: datos.equipoId,
    cancha_id: datos.canchaId,
    dia_semana: datos.diaSemana,
    hora_inicio: datos.horaInicio,
    entrenador_habitual_id: datos.entrenadorId,
  })

  if (error) return { ok: false, error: 'No se ha podido crear el horario: ' + error.message }
  return { ok: true }
}

export async function guardarHorario(horarioId: string, datos: DatosHorario): Promise<ResultadoHorarios> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } = await supabase
    .from('horarios_recurrentes')
    .update({
      equipo_id: datos.equipoId,
      cancha_id: datos.canchaId,
      dia_semana: datos.diaSemana,
      hora_inicio: datos.horaInicio,
      entrenador_habitual_id: datos.entrenadorId,
    })
    .eq('id', horarioId)

  if (error) return { ok: false, error: 'No se ha podido guardar: ' + error.message }
  return { ok: true }
}

export async function borrarHorario(horarioId: string): Promise<ResultadoHorarios> {
  const supabase = await crearClienteSupabaseServidor()

  const { data: incidenciasResueltas, error } = await supabase.rpc('borrar_horario_recurrente', {
    p_horario_id: horarioId,
  })

  if (error) return { ok: false, error: 'No se ha podido borrar: ' + error.message }

  // Si alguna sesión tenía un aviso de conflicto precisamente contra este
  // horario, la RPC ya lo ha resuelto — avisa por email de que ya no hay
  // conflicto, igual que al cancelar un entrenamiento. Ya en el servidor, se
  // llama directamente a notificarConflictoResuelto() en vez de hacer
  // fetch a /api/notificar-conflicto-resuelto.
  for (const fila of incidenciasResueltas ?? []) {
    notificarConflictoResuelto(fila.incidencia_id).catch(() => {})
  }

  return { ok: true }
}
