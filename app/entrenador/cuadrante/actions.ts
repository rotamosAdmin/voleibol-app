'use server'

import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { conTransaccion } from '@/lib/db/conTransaccion'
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

async function usuarioActual(): Promise<string | null> {
  const supabase = await crearClienteSupabaseServidor()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user?.id ?? null
}

export async function cancelarCuadrante(
  objetivo: ObjetivoCancelacion,
  motivo: string,
  contexto: ContextoEmailCuadrante
): Promise<ResultadoCuadrante> {
  const usuarioId = await usuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    // cancelar_entrenamiento()/cancelar_ocurrencia_horario() son SECURITY
    // DEFINER y ya comprueban permisos internamente (raise exception si no
    // los tiene) — basta con invocarlas dentro de la misma transacción que
    // fija app.current_user_id, sin duplicar el chequeo aquí (mismo patrón
    // que borrarEntrenamientoPuntual, techdebt #152).
    const incidenciasResueltas = await conTransaccion(async (client) => {
      if (objetivo.modo === 'sesion') {
        const { rows } = await client.query<{ incidencia_id: string }>(
          'select * from cancelar_entrenamiento($1, $2)',
          [objetivo.sesionId, motivo]
        )
        return rows
      }
      await client.query('select cancelar_ocurrencia_horario($1, $2, $3)', [objetivo.horarioId, objetivo.fecha, motivo])
      return []
    }, usuarioId)

    // Si al cancelar se ha resuelto algún conflicto de horario, avisa al
    // gestor de material de que ya no hace falta que se preocupe por ello
    // (solo aplica al modo 'sesion' — cancelar_ocurrencia_horario no
    // devuelve incidencias porque una ocurrencia futura sin materializar no
    // puede tener ninguna abierta todavía). Ya en el servidor, se llama
    // directamente a las funciones de lib/notificarIncidencia.ts en vez de
    // hacer fetch a sus rutas API.
    for (const fila of incidenciasResueltas) {
      notificarConflictoResuelto(fila.incidencia_id).catch(() => {})
    }

    // Avisa al resto de entrenadores de que ha quedado libre un hueco de
    // cancha — puramente informativo, quien quiera aprovecharlo tiene que
    // crear su propio entrenamiento puntual a mano (ver issue #4).
    notificarHuecoLiberado({ ...contexto, motivo, canceladoPorId: usuarioId }).catch(() => {})

    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido cancelar: ' + (error as Error).message }
  }
}

export async function deshacerCancelacionCuadrante(
  objetivo: ObjetivoCancelacion,
  motivo: string,
  contexto: ContextoEmailCuadrante
): Promise<ResultadoCuadrante> {
  const usuarioId = await usuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    // Mismo criterio que cancelarCuadrante(): deshacer_cancelacion_entrenamiento()/
    // deshacer_cancelacion_ocurrencia() son SECURITY DEFINER y ya comprueban
    // permisos internamente.
    await conTransaccion(async (client) => {
      if (objetivo.modo === 'sesion') {
        await client.query('select deshacer_cancelacion_entrenamiento($1, $2)', [objetivo.sesionId, motivo])
      } else {
        await client.query('select deshacer_cancelacion_ocurrencia($1, $2, $3)', [objetivo.horarioId, objetivo.fecha, motivo])
      }
    }, usuarioId)

    // Avisa al resto de entrenadores de que el hueco que se había dado por
    // libre ya no lo está — el entrenamiento finalmente sí se va a realizar.
    notificarHuecoOcupado({ ...contexto, motivo, deshechoPorId: usuarioId }).catch(() => {})

    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido deshacer: ' + (error as Error).message }
  }
}
