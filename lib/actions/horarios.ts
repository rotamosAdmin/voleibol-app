'use server'

import { accionConSesion, lecturaConPermiso } from '@/lib/actions/accion'
import { cualquierSesion } from '@/lib/actions/autorizaciones'
import { notificarCambioEntrenadorSesion } from '@/lib/notificarSesion'
import { enSegundoPlano } from '@/lib/segundoPlano'

export type ReasignacionSesionHoy = { entrenador_real_nombre: string }

type CambioEntrenadorSesion = {
  entrenador_anterior_id: string
  entrenador_nuevo_nombre: string
  equipo_nombre: string
  pabellon_nombre: string | null
  cancha_nombre: string | null
  fecha_hora: string
}

/**
 * RPC comprobar_reasignacion_sesion_planificada_hoy — usada por
 * useDecisionCambioEntrenador() (lib/sincronizarEntrenadorHorario.ts) antes
 * de guardar un cambio de entrenador_habitual_id (issues #71/#79). La RPC es
 * SECURITY DEFINER y ya comprueba es_admin() internamente (raise exception
 * si no); a diferencia de supabase-js (nunca lanzaba, solo devolvía
 * `{error}` y el código ignoraba ese caso devolviendo `[]`), invocarla por
 * SQL directo sí lanza — el catch conserva el mismo no-op silencioso de
 * siempre para quien no sea admin.
 */
export async function comprobarReasignacionSesionPlanificadaHoy(
  horarioId: string,
  nuevoEntrenadorHabitualId: string
): Promise<ReasignacionSesionHoy[]> {
  try {
    return await lecturaConPermiso<ReasignacionSesionHoy[]>(
      cualquierSesion,
      async (client) => {
        const { rows } = await client.query<ReasignacionSesionHoy>(
          'select * from comprobar_reasignacion_sesion_planificada_hoy($1, $2)',
          [horarioId, nuevoEntrenadorHabitualId]
        )
        return rows
      },
      []
    )
  } catch {
    return []
  }
}

/**
 * RPC sincronizar_entrenador_sesion_planificada_hoy — usada por
 * sincronizarEntrenadorSesionDeHoy() (lib/sincronizarEntrenadorHorario.ts)
 * tras guardar. Si de verdad sustituye a un entrenador ya reasignado, avisa
 * por email al saliente. La RPC ya comprueba es_admin() internamente (raise
 * exception si no) — el catch conserva el mismo no-op silencioso de antes;
 * ya no hace falta releer perfiles.rol tras la llamada (esa comprobación era
 * inalcanzable en la práctica: si la RPC devuelve cambios sin lanzar,
 * es porque quien llama ya es admin).
 */
export async function sincronizarEntrenadorSesionPlanificadaHoy(
  horarioId: string,
  deshacerReasignacion: boolean
): Promise<void> {
  // Si quien llama no es admin (o cualquier otro fallo), la acción no sincroniza
  // nada ni avisa por email: el fallo queda solo en el log.
  const resultado = await accionConSesion<{ ok: true; cambios: CambioEntrenadorSesion[] }>(
    async (client) => {
      const { rows } = await client.query<CambioEntrenadorSesion>(
        'select * from sincronizar_entrenador_sesion_planificada_hoy($1, $2)',
        [horarioId, deshacerReasignacion]
      )
      return { ok: true, cambios: rows }
    },
    { contexto: 'sincronizarEntrenadorSesionPlanificadaHoy:' }
  )
  if (!resultado.ok) return

  for (const cambio of resultado.cambios) {
    enSegundoPlano('cambio de entrenador de sesión', () =>
      notificarCambioEntrenadorSesion({
        entrenadorAnteriorId: cambio.entrenador_anterior_id,
        entrenadorNuevoNombre: cambio.entrenador_nuevo_nombre,
        equipoNombre: cambio.equipo_nombre,
        pabellonNombre: cambio.pabellon_nombre,
        canchaNombre: cambio.cancha_nombre,
        fechaHora: cambio.fecha_hora,
      })
    )
  }
}
