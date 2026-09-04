import type { SupabaseClient } from '@supabase/supabase-js'
import { fechaHoyEnZonaClub, construirFechaHoraDeHoy } from './zonaHoraria'
import { tipoBalonDeEquipo } from './clasificacionEquipos'
import { notificarIncidencia } from './notificarIncidencia'

/**
 * Comprueba los horarios recurrentes de HOY para este entrenador y, si
 * todavía no existe una sesión generada para alguno de ellos, la crea —
 * calculando el tipo de balón correcto (V4000 o V5000) según el tipo de
 * liga del equipo. Si la ocurrencia de hoy tenía una cancelación pendiente
 * (creada desde el cuadrante para una fecha que en su momento era futura,
 * ver `horarios_ocurrencias_canceladas`), la sesión nace directamente en
 * estado 'cancelada', con el motivo ya guardado, y el override se retira
 * (la sesión real pasa a ser la fuente de verdad).
 * Es seguro llamarla en cada visita: si la sesión ya existe, no duplica
 * nada (se apoya en el índice único de la base de datos).
 *
 * Devuelve las sesiones de hoy para este entrenador, incluidas las
 * canceladas mientras el hueco siga libre (para poder deshacerlas) —
 * excluye solo las que ya han sido "tomadas" por otro entrenamiento en la
 * misma cancha y horario.
 */
export async function asegurarSesionesDeHoy(supabase: SupabaseClient, usuarioId: string) {
  const { fechaISO, diaSemana } = fechaHoyEnZonaClub()

  const { data: horarios, error: errorHorarios } = await supabase
    .from('horarios_recurrentes')
    .select('id, equipo_id, cancha_id, hora_inicio, duracion_minutos, entrenador_habitual_id, equipos(tipo_liga)')
    .eq('entrenador_habitual_id', usuarioId)
    .eq('dia_semana', diaSemana)
    .lte('vigente_desde', fechaISO)
    .or(`vigente_hasta.is.null,vigente_hasta.gte.${fechaISO}`)

  if (errorHorarios) {
    throw new Error('No se han podido consultar los horarios planificados: ' + errorHorarios.message)
  }

  if (horarios && horarios.length > 0) {
    const { data: cancelacionesHoy } = await supabase
      .from('horarios_ocurrencias_canceladas')
      .select('horario_recurrente_id, motivo')
      .eq('fecha', fechaISO)
      .in('horario_recurrente_id', horarios.map((h: any) => h.id))

    const motivoCanceladoPorHorario = new Map(
      (cancelacionesHoy ?? []).map((c: any) => [c.horario_recurrente_id, c.motivo])
    )

    const filasNuevas = await Promise.all(
      horarios.map(async (horario: any) => {
        const motivoCancelacion = motivoCanceladoPorHorario.get(horario.id) ?? null
        const tipoBalon = tipoBalonDeEquipo(horario.equipos?.tipo_liga ?? null)

        if (motivoCancelacion) {
          return {
            horario_recurrente_id: horario.id,
            equipo_id: horario.equipo_id,
            cancha_id: horario.cancha_id,
            entrenador_asignado_id: horario.entrenador_habitual_id,
            entrenador_real_id: horario.entrenador_habitual_id,
            fecha_hora: construirFechaHoraDeHoy(horario.hora_inicio.slice(0, 5)),
            duracion_minutos: horario.duracion_minutos,
            tipo_balon: tipoBalon,
            balones_recibidos: 0,
            estado: 'cancelada' as const,
            motivo_cancelacion: motivoCancelacion,
          }
        }

        const { data: disponibles } = await supabase.rpc('balones_disponibles_cancha', {
          p_cancha_id: horario.cancha_id,
          p_tipo_balon: tipoBalon,
        })

        return {
          horario_recurrente_id: horario.id,
          equipo_id: horario.equipo_id,
          cancha_id: horario.cancha_id,
          entrenador_asignado_id: horario.entrenador_habitual_id,
          entrenador_real_id: horario.entrenador_habitual_id,
          fecha_hora: construirFechaHoraDeHoy(horario.hora_inicio.slice(0, 5)),
          duracion_minutos: horario.duracion_minutos,
          tipo_balon: tipoBalon,
          balones_recibidos: disponibles ?? 0,
          estado: 'pendiente' as const,
        }
      })
    )

    const { data: filasInsertadas, error: errorInsercion } = await supabase
      .from('sesiones')
      .upsert(filasNuevas, {
        onConflict: 'horario_recurrente_id,fecha_hora',
        ignoreDuplicates: true,
      })
      .select('id')

    if (errorInsercion) {
      throw new Error('No se han podido generar las sesiones de hoy: ' + errorInsercion.message)
    }

    // Una vez materializada la sesión de hoy (cancelada o no), el override
    // ya no es la fuente de verdad — se retira para no dejar bookkeeping
    // duplicado.
    if (motivoCanceladoPorHorario.size > 0) {
      await supabase
        .from('horarios_ocurrencias_canceladas')
        .delete()
        .eq('fecha', fechaISO)
        .in('horario_recurrente_id', [...motivoCanceladoPorHorario.keys()])
    }

    // Si al generarse alguna de estas sesiones el trigger de la base de
    // datos ha detectado un solapamiento con otra ya existente (p. ej. un
    // entrenamiento puntual creado antes de que este horario se generara),
    // avisa al gestor de material por email — igual que al reportar una
    // incidencia manualmente. No hay URL relativa a la que hacer fetch
    // porque esto corre en el servidor, así que se llama a la función
    // directamente en vez de a la ruta API.
    if (filasInsertadas && filasInsertadas.length > 0) {
      const { data: incidenciasConflicto } = await supabase
        .from('incidencias')
        .select('id')
        .in('sesion_id', filasInsertadas.map((f) => f.id))
        .eq('tipo', 'conflicto_horario')

      for (const incidencia of incidenciasConflicto ?? []) {
        try {
          await notificarIncidencia(supabase, incidencia.id)
        } catch {
          // No bloquea la carga de la pantalla del entrenador si el email falla
        }
      }
    }
  }

  const { data: sesionesDeHoy, error: errorLectura } = await supabase
    .from('sesiones')
    .select(`
      id, fecha_hora, duracion_minutos, balones_recibidos, balones_perdidos, estado, motivo_cancelacion,
      horario_recurrente_id, entrenador_asignado_id, entrenador_real_id,
      equipos ( nombre, entrenador_principal_id, entrenador_secundario_id ),
      canchas ( nombre, pabellones ( nombre ) ),
      entrenador_asignado:perfiles!sesiones_entrenador_asignado_id_fkey ( nombre ),
      entrenador_real:perfiles!sesiones_entrenador_real_id_fkey ( nombre )
    `)
    .or(`entrenador_asignado_id.eq.${usuarioId},entrenador_real_id.eq.${usuarioId}`)
    .gte('fecha_hora', `${fechaISO}T00:00:00`)
    .lt('fecha_hora', `${fechaISO}T23:59:59`)
    .order('fecha_hora')

  if (errorLectura) {
    throw new Error('No se han podido cargar las sesiones de hoy: ' + errorLectura.message)
  }

  const canceladas = (sesionesDeHoy ?? []).filter((s: any) => s.estado === 'cancelada')
  const huecoLibrePorSesion = new Map<string, boolean>()
  await Promise.all(
    canceladas.map(async (s: any) => {
      const { data: sigueEnConflicto } = await supabase.rpc('sesion_sigue_en_conflicto', { p_sesion_id: s.id })
      huecoLibrePorSesion.set(s.id, !sigueEnConflicto)
    })
  )

  // Las canceladas de hoy se mantienen visibles (con opción de deshacer)
  // mientras nadie más haya ocupado ya el hueco — ver issue #4.
  return (sesionesDeHoy ?? []).filter((s: any) => s.estado !== 'cancelada' || huecoLibrePorSesion.get(s.id))
}
