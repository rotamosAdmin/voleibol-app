'use server'

import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { notificarConflictoResuelto } from '@/lib/notificarIncidencia'

export type ResultadoEquipoFicha = { ok: true } | { ok: false; error: string }

async function avisarIncidenciasResueltas(incidenciasResueltas: { incidencia_id: string }[] | null) {
  for (const fila of incidenciasResueltas ?? []) {
    notificarConflictoResuelto(fila.incidencia_id).catch(() => {})
  }
}

export async function actualizarEntrenadoresEquipo(
  equipoId: string,
  principal: string,
  segundo: string
): Promise<ResultadoEquipoFicha> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } = await supabase
    .from('equipos')
    .update({
      entrenador_principal_id: principal || null,
      entrenador_secundario_id: segundo || null,
    })
    .eq('id', equipoId)

  if (error) return { ok: false, error: 'No se ha podido guardar: ' + error.message }
  return { ok: true }
}

export async function borrarEntrenamientoPuntual(sesionId: string): Promise<ResultadoEquipoFicha> {
  const supabase = await crearClienteSupabaseServidor()

  const { data: incidenciasResueltas, error } = await supabase.rpc('borrar_entrenamiento_puntual', {
    p_sesion_id: sesionId,
  })

  if (error) return { ok: false, error: 'No se ha podido borrar: ' + error.message }

  // Si alguna otra sesión de la misma cancha tenía un aviso de conflicto
  // precisamente contra esta, la RPC ya lo ha resuelto — avisa por email de
  // que ya no hay conflicto, igual que al cancelar o borrar un horario. Ya
  // en el servidor, se llama directamente a notificarConflictoResuelto() en
  // vez de hacer fetch a /api/notificar-conflicto-resuelto.
  await avisarIncidenciasResueltas(incidenciasResueltas)
  return { ok: true }
}

export type HorarioExistente = {
  id: string
  dia_semana: number
  hora_inicio: string
  duracion_minutos: number | null
  vigente_desde: string
  vigente_hasta: string | null
  equipos: { nombre: string } | null
}

export async function comprobarSolapamientoHorarios(
  canchaId: string,
  diaSemana: number,
  horarioIdExcluir?: string
): Promise<{ ok: true; existentes: HorarioExistente[] } | { ok: false; error: string }> {
  const supabase = await crearClienteSupabaseServidor()

  let consulta = supabase
    .from('horarios_recurrentes')
    .select('id, dia_semana, hora_inicio, duracion_minutos, vigente_desde, vigente_hasta, equipos(nombre)')
    .eq('cancha_id', canchaId)
    .in('dia_semana', [(diaSemana + 6) % 7, diaSemana, (diaSemana + 1) % 7])

  if (horarioIdExcluir) {
    consulta = consulta.neq('id', horarioIdExcluir)
  }

  const { data, error } = await consulta

  if (error) return { ok: false, error: 'No se ha podido comprobar disponibilidad: ' + error.message }
  return { ok: true, existentes: (data ?? []) as unknown as HorarioExistente[] }
}

export async function crearHorarioEquipo(datos: {
  equipoId: string
  canchaId: string
  diaSemana: number
  horaInicio: string
  duracionMinutos: number
  entrenadorId: string
}): Promise<ResultadoEquipoFicha> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } = await supabase.from('horarios_recurrentes').insert({
    equipo_id: datos.equipoId,
    cancha_id: datos.canchaId,
    dia_semana: datos.diaSemana,
    hora_inicio: datos.horaInicio,
    duracion_minutos: datos.duracionMinutos,
    entrenador_habitual_id: datos.entrenadorId,
  })

  if (error) return { ok: false, error: 'No se ha podido crear: ' + error.message }
  return { ok: true }
}

export async function guardarHorarioEquipo(
  horarioId: string,
  datos: {
    diaSemana: number
    horaInicio: string
    duracionMinutos: number
    canchaId: string
    entrenadorId: string
  }
): Promise<ResultadoEquipoFicha> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } = await supabase
    .from('horarios_recurrentes')
    .update({
      dia_semana: datos.diaSemana,
      hora_inicio: datos.horaInicio,
      duracion_minutos: datos.duracionMinutos,
      cancha_id: datos.canchaId,
      entrenador_habitual_id: datos.entrenadorId,
    })
    .eq('id', horarioId)

  if (error) return { ok: false, error: 'No se ha podido guardar: ' + error.message }
  return { ok: true }
}

export async function borrarHorarioEquipo(horarioId: string): Promise<ResultadoEquipoFicha> {
  const supabase = await crearClienteSupabaseServidor()

  const { data: incidenciasResueltas, error } = await supabase.rpc('borrar_horario_recurrente', {
    p_horario_id: horarioId,
  })

  if (error) return { ok: false, error: 'No se ha podido borrar: ' + error.message }

  await avisarIncidenciasResueltas(incidenciasResueltas)
  return { ok: true }
}
