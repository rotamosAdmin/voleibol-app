'use server'

import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { notificarCambioEntrenadorSesion } from '@/lib/notificarIncidencia'

export type ReasignacionSesionHoy = { entrenador_real_nombre: string }

/**
 * RPC comprobar_reasignacion_sesion_planificada_hoy — usada por
 * useDecisionCambioEntrenador() (lib/sincronizarEntrenadorHorario.ts) antes
 * de guardar un cambio de entrenador_habitual_id (issues #71/#79).
 */
export async function comprobarReasignacionSesionPlanificadaHoy(
  horarioId: string,
  nuevoEntrenadorHabitualId: string
): Promise<ReasignacionSesionHoy[]> {
  const supabase = await crearClienteSupabaseServidor()
  const { data } = await supabase.rpc('comprobar_reasignacion_sesion_planificada_hoy', {
    p_horario_id: horarioId,
    p_nuevo_entrenador_habitual_id: nuevoEntrenadorHabitualId,
  })
  return data ?? []
}

/**
 * RPC sincronizar_entrenador_sesion_planificada_hoy — usada por
 * sincronizarEntrenadorSesionDeHoy() (lib/sincronizarEntrenadorHorario.ts)
 * tras guardar. Si de verdad sustituye a un entrenador ya reasignado,
 * avisa por email al saliente (antes se hacía con un fetch a
 * /api/notificar-cambio-entrenador-sesion desde el navegador; al correr ya
 * en el servidor, se llama directamente a notificarCambioEntrenadorSesion(),
 * replicando aquí mismo el chequeo de rol admin que antes hacía esa ruta).
 */
export async function sincronizarEntrenadorSesionPlanificadaHoy(
  horarioId: string,
  deshacerReasignacion: boolean
): Promise<void> {
  const supabase = await crearClienteSupabaseServidor()

  const { data: cambios } = await supabase.rpc('sincronizar_entrenador_sesion_planificada_hoy', {
    p_horario_id: horarioId,
    p_deshacer_reasignacion: deshacerReasignacion,
  })

  if (!cambios || cambios.length === 0) return

  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return

  const { data: perfil } = await supabase.from('perfiles').select('rol').eq('id', user.id).single()
  if (perfil?.rol !== 'admin') return

  for (const cambio of cambios) {
    notificarCambioEntrenadorSesion({
      entrenadorAnteriorId: cambio.entrenador_anterior_id,
      entrenadorNuevoNombre: cambio.entrenador_nuevo_nombre,
      equipoNombre: cambio.equipo_nombre,
      pabellonNombre: cambio.pabellon_nombre,
      canchaNombre: cambio.cancha_nombre,
      fechaHora: cambio.fecha_hora,
    }).catch(() => {})
  }
}
