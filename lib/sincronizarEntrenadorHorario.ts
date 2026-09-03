import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Tras cambiar el entrenador habitual de un horario planificado, sincroniza
 * la sesión de HOY de ese horario si ya se había materializado (bug #71:
 * antes se quedaba para siempre con el entrenador antiguo). Si esa sesión
 * ya había sido reasignada manualmente a otra persona
 * (`reasignar_sesion()`), pregunta al admin si quiere deshacer esa
 * reasignación o dejarla como está, en vez de decidirlo en silencio.
 */
export async function sincronizarEntrenadorSesionDeHoy(supabase: SupabaseClient, horarioId: string) {
  const { data: reasignaciones } = await supabase.rpc('comprobar_reasignacion_sesion_planificada_hoy', {
    p_horario_id: horarioId,
  })

  let deshacerReasignacion = false
  if (reasignaciones && reasignaciones.length > 0) {
    deshacerReasignacion = confirm(
      `La sesión de hoy de este horario ya fue reasignada manualmente a ${reasignaciones[0].entrenador_real_nombre}.\n\n` +
        'Aceptar: deshacer esa reasignación — pasará a estar a cargo del nuevo entrenador habitual.\n' +
        'Cancelar: dejarla como está, sin ningún cambio.'
    )
  }

  await supabase.rpc('sincronizar_entrenador_sesion_planificada_hoy', {
    p_horario_id: horarioId,
    p_deshacer_reasignacion: deshacerReasignacion,
  })
}
