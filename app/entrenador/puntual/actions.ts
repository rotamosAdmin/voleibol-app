'use server'

import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { notificarIncidencia } from '@/lib/notificarIncidencia'
import { ordenarPabellonesConCanchas } from '@/lib/ordenarCanchas'

export type CanchaPuntual = { id: string; nombre: string }
export type PabellonPuntual = { id: string; nombre: string; canchas: CanchaPuntual[] }
export type EquipoPuntual = { id: string; nombre: string; tipo_liga: string | null }

export async function cargarDatosEntrenamientoPuntual(): Promise<{
  misEquipos: EquipoPuntual[]
  todosLosEquipos: EquipoPuntual[]
  pabellones: PabellonPuntual[]
}> {
  const supabase = await crearClienteSupabaseServidor()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const [{ data: eq }, { data: pab }, { data: misHorarios }] = await Promise.all([
    supabase.from('equipos').select('id, nombre, tipo_liga').order('nombre'),
    supabase.from('pabellones').select('id, nombre, canchas(id, nombre)').order('nombre'),
    user
      ? supabase
          .from('horarios_recurrentes')
          .select('equipo_id, equipos(id, nombre, tipo_liga)')
          .eq('entrenador_habitual_id', user.id)
      : Promise.resolve({ data: [] as any[] }),
  ])

  const vistos = new Set<string>()
  const misEquipos: EquipoPuntual[] = []
  for (const h of misHorarios ?? []) {
    const equipo = (h as any).equipos
    if (equipo && !vistos.has(equipo.id)) {
      vistos.add(equipo.id)
      misEquipos.push(equipo)
    }
  }

  return {
    misEquipos,
    todosLosEquipos: eq ?? [],
    pabellones: ordenarPabellonesConCanchas((pab as any) ?? []),
  }
}

export type ConflictoHorarioPuntual = { equipo_nombre: string; hora_texto: string }

export async function comprobarConflictoHorarioPuntual(
  canchaId: string,
  fechaHora: string,
  duracionMinutos: number
): Promise<{ ok: true; conflictos: ConflictoHorarioPuntual[] } | { ok: false; error: string }> {
  const supabase = await crearClienteSupabaseServidor()

  const { data, error } = await supabase.rpc('comprobar_conflicto_horario', {
    p_cancha_id: canchaId,
    p_fecha_hora: fechaHora,
    p_duracion_minutos: duracionMinutos,
  })

  if (error) return { ok: false, error: 'No se ha podido comprobar disponibilidad: ' + error.message }
  return { ok: true, conflictos: data ?? [] }
}

export async function crearEntrenamientoPuntual(datos: {
  equipoId: string
  canchaId: string
  fechaHora: string
  duracionMinutos: number
  tipoBalon: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await crearClienteSupabaseServidor()

  const { data: disponibles } = await supabase.rpc('balones_disponibles_cancha', {
    p_cancha_id: datos.canchaId,
    p_tipo_balon: datos.tipoBalon,
  })

  const { data: nuevaSesionId, error: errorCrear } = await supabase.rpc('crear_entrenamiento_puntual', {
    p_equipo_id: datos.equipoId,
    p_cancha_id: datos.canchaId,
    p_fecha_hora: datos.fechaHora,
    p_balones_recibidos: disponibles ?? 0,
    p_duracion_minutos: datos.duracionMinutos,
    p_tipo_balon: datos.tipoBalon,
  })

  if (errorCrear) return { ok: false, error: 'No se ha podido crear el entrenamiento: ' + errorCrear.message }

  // Si al crear el entrenamiento se ha detectado un solapamiento, la RPC ya
  // ha dejado creada una incidencia de tipo conflicto_horario — hay que
  // avisar al gestor de material por email, igual que con cualquier otra
  // incidencia (no bloquea la creación si falla). Ya en el servidor, se
  // llama directamente a notificarIncidencia() en vez de hacer fetch a
  // /api/notificar-incidencia.
  const { data: incidenciaConflicto } = await supabase
    .from('incidencias')
    .select('id')
    .eq('sesion_id', nuevaSesionId)
    .eq('tipo', 'conflicto_horario')
    .maybeSingle()

  if (incidenciaConflicto) {
    notificarIncidencia(supabase, incidenciaConflicto.id).catch(() => {})
  }

  return { ok: true }
}
