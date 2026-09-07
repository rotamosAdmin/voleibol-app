'use server'

import type { PoolClient } from 'pg'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { notificarConflictoResuelto, notificarHuecoLiberado, notificarHuecoOcupado } from '@/lib/notificarIncidencia'

export type ResultadoSesion = { ok: true } | { ok: false; error: string }

export type ContextoEmailSesion = {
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

// Replica la policy "Solo quien lleva la sesión ahora mismo puede editarla"
// (entrenador_real_id = app_current_user_id() OR es_admin()) — la conexión
// pg no pasa por PostgREST, así que un UPDATE directo sobre sesiones ya no
// hereda RLS gratis (techdebt #171): hay que comprobarla a mano.
async function puedeEditarSesion(client: PoolClient, sesionId: string, usuarioId: string): Promise<boolean> {
  const { rows } = await client.query<{ es_admin: boolean; entrenador_real_id: string | null }>(
    'select es_admin() as es_admin, entrenador_real_id from sesiones where id = $1',
    [sesionId]
  )
  const fila = rows[0]
  if (!fila) return false
  return fila.es_admin || fila.entrenador_real_id === usuarioId
}

export async function actualizarBalonesRecibidos(
  sesionId: string,
  valor: number,
  marcarEnCurso: boolean
): Promise<ResultadoSesion> {
  const usuarioId = await usuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const autorizado = await conTransaccion(async (client) => {
      if (!(await puedeEditarSesion(client, sesionId, usuarioId))) return false

      if (marcarEnCurso) {
        await client.query(
          "update sesiones set balones_recibidos = $1, balones_recibidos_confirmado = true, estado = 'en_curso' where id = $2",
          [valor, sesionId]
        )
      } else {
        await client.query(
          'update sesiones set balones_recibidos = $1, balones_recibidos_confirmado = true where id = $2',
          [valor, sesionId]
        )
      }
      return true
    }, usuarioId)

    if (!autorizado) return { ok: false, error: 'No tienes permiso sobre esta sesión' }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido guardar: ' + (error as Error).message }
  }
}

export async function actualizarBalonesPerdidos(
  sesionId: string,
  valor: number,
  marcarEnCurso: boolean
): Promise<ResultadoSesion> {
  const usuarioId = await usuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const autorizado = await conTransaccion(async (client) => {
      if (!(await puedeEditarSesion(client, sesionId, usuarioId))) return false

      if (marcarEnCurso) {
        await client.query("update sesiones set balones_perdidos = $1, estado = 'en_curso' where id = $2", [
          valor,
          sesionId,
        ])
      } else {
        await client.query('update sesiones set balones_perdidos = $1 where id = $2', [valor, sesionId])
      }
      return true
    }, usuarioId)

    if (!autorizado) return { ok: false, error: 'No tienes permiso sobre esta sesión' }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido guardar: ' + (error as Error).message }
  }
}

export async function reasignarSesion(
  sesionId: string,
  nuevoEntrenadorId: string | null
): Promise<ResultadoSesion> {
  const usuarioId = await usuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    await conTransaccion(async (client) => {
      await client.query('select reasignar_sesion($1, $2)', [sesionId, nuevoEntrenadorId])
    }, usuarioId)

    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido reasignar: ' + (error as Error).message }
  }
}

export async function guardarNotaHorario(sesionId: string, nota: string): Promise<ResultadoSesion> {
  const usuarioId = await usuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const autorizado = await conTransaccion(async (client) => {
      if (!(await puedeEditarSesion(client, sesionId, usuarioId))) return false

      await client.query('update sesiones set nota_horario_real = $1 where id = $2', [nota.trim() || null, sesionId])
      return true
    }, usuarioId)

    if (!autorizado) return { ok: false, error: 'No tienes permiso sobre esta sesión' }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido guardar la nota: ' + (error as Error).message }
  }
}

export async function cancelarEntrenamientoSesion(
  sesionId: string,
  motivo: string,
  contexto: ContextoEmailSesion
): Promise<ResultadoSesion> {
  const usuarioId = await usuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    // cancelar_entrenamiento() es SECURITY DEFINER y ya comprueba permisos
    // internamente — mismo patrón que cancelarCuadrante(), techdebt #155.
    const incidenciasResueltas = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ incidencia_id: string }>(
        'select * from cancelar_entrenamiento($1, $2)',
        [sesionId, motivo]
      )
      return rows
    }, usuarioId)

    // Si al cancelar se ha resuelto algún conflicto de horario (el propio o
    // el de otra sesión que colisionaba con esta), avisa al gestor de
    // material de que ya no hace falta que se preocupe por ello.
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

export async function deshacerCancelacionSesion(
  sesionId: string,
  motivo: string,
  contexto: ContextoEmailSesion
): Promise<ResultadoSesion> {
  const usuarioId = await usuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    await conTransaccion(async (client) => {
      await client.query('select deshacer_cancelacion_entrenamiento($1, $2)', [sesionId, motivo])
    }, usuarioId)

    // Avisa al resto de entrenadores de que el hueco que se había dado por
    // libre ya no lo está — el entrenamiento finalmente sí se va a realizar.
    notificarHuecoOcupado({ ...contexto, motivo, deshechoPorId: usuarioId }).catch(() => {})

    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido deshacer: ' + (error as Error).message }
  }
}

export async function finalizarSesion(sesionId: string): Promise<ResultadoSesion> {
  const usuarioId = await usuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const autorizado = await conTransaccion(async (client) => {
      if (!(await puedeEditarSesion(client, sesionId, usuarioId))) return false

      await client.query("update sesiones set estado = 'finalizada' where id = $1", [sesionId])
      return true
    }, usuarioId)

    if (!autorizado) return { ok: false, error: 'No tienes permiso sobre esta sesión' }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido finalizar: ' + (error as Error).message }
  }
}
