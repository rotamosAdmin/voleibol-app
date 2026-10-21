'use server'

import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { notificarConflictoResuelto, notificarHuecoLiberado, notificarHuecoOcupado } from '@/lib/notificarIncidencia'
import { enSegundoPlano } from '@/lib/segundoPlano'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { referenciaDeSesion, requiereChecklist } from '@/lib/pabellones/cierrePabellon'
import { avisarIncidenciasBalones, sincronizarBalonesSesion } from '@/lib/pabellones/incidenciasBalones'

// `requiereChecklist` (feature #450): era la última actividad del día en un
// pabellón con checklist de cierre, así que no se finaliza hasta completarla.
export type ResultadoSesion = { ok: true } | { ok: false; error: string; requiereChecklist?: true }

export type ContextoEmailSesion = {
  equipoNombre: string
  pabellonNombre: string | null
  canchaNombre: string | null
  fechaHora: string
  duracionMinutos: number | null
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

// Issue #261: el delta (+1/-1) de balones se aplica solo a `sesionId` (la
// sesión "principal" de la pantalla) — el total mostrado en pantalla es la
// suma de las dos filas subyacentes, calculado en page.tsx en cada carga;
// no hace falta escribir nada en la pareja porque su propio valor no ha
// cambiado.
// Feature #267: si lo que cuenta el entrenador al empezar es menos de lo
// debido, se abre (o actualiza, o retira si ya no falta ninguno) la incidencia
// de material de la sesión; `sesionParejaId` suma la otra pista si está fusionada.
export async function actualizarBalonesRecibidos(
  sesionId: string,
  valor: number,
  marcarEnCurso: boolean,
  sesionParejaId?: string | null
): Promise<ResultadoSesion> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    let incidenciaId: string | null = null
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
      incidenciaId = await sincronizarBalonesSesion(client, { sesionId, parejaId: sesionParejaId, origen: 'inicio' })
      return true
    }, usuarioId)

    if (!autorizado) return { ok: false, error: 'No tienes permiso sobre esta sesión' }
    avisarIncidenciasBalones([incidenciaId])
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
  const usuarioId = await obtenerUsuarioActual()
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

// Issue #261: si la sesión está fusionada (issue #259), reasigna también la
// pareja en la misma transacción — un entrenamiento fusionado tiene un
// único entrenador, nunca dos sesiones con `entrenador_real_id` distinto.
export async function reasignarSesion(
  sesionId: string,
  nuevoEntrenadorId: string | null,
  sesionParejaId?: string | null
): Promise<ResultadoSesion> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    await conTransaccion(async (client) => {
      await client.query('select reasignar_sesion($1, $2)', [sesionId, nuevoEntrenadorId])
      if (sesionParejaId) {
        await client.query('select reasignar_sesion($1, $2)', [sesionParejaId, nuevoEntrenadorId])
      }
    }, usuarioId)

    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido reasignar: ' + (error as Error).message }
  }
}

export async function guardarNotaHorario(sesionId: string, nota: string): Promise<ResultadoSesion> {
  const usuarioId = await obtenerUsuarioActual()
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

// Issue #261: si está fusionada, cancela también la pareja en la misma
// transacción — las dos pistas son un único entrenamiento, así que se
// cancelan (o no) juntas.
export async function cancelarEntrenamientoSesion(
  sesionId: string,
  motivo: string,
  contexto: ContextoEmailSesion,
  sesionParejaId?: string | null
): Promise<ResultadoSesion> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    // cancelar_entrenamiento() es SECURITY DEFINER y ya comprueba permisos
    // internamente — mismo patrón que cancelarCuadrante(), techdebt #155.
    const incidenciasResueltas = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ incidencia_id: string }>(
        'select * from cancelar_entrenamiento($1, $2)',
        [sesionId, motivo]
      )
      if (sesionParejaId) {
        const { rows: filasPareja } = await client.query<{ incidencia_id: string }>(
          'select * from cancelar_entrenamiento($1, $2)',
          [sesionParejaId, motivo]
        )
        rows.push(...filasPareja)
      }
      return rows
    }, usuarioId)

    // Si al cancelar se ha resuelto algún conflicto de horario (el propio o
    // el de otra sesión que colisionaba con esta), avisa al gestor de
    // material de que ya no hace falta que se preocupe por ello.
    for (const fila of incidenciasResueltas) {
      enSegundoPlano('notificarConflictoResuelto', () => notificarConflictoResuelto(fila.incidencia_id))
    }

    // Avisa al resto de entrenadores de que ha quedado libre un hueco de
    // cancha — puramente informativo, quien quiera aprovecharlo tiene que
    // crear su propio entrenamiento puntual a mano (ver issue #4).
    enSegundoPlano('notificarHuecoLiberado', () => notificarHuecoLiberado({ ...contexto, motivo, canceladoPorId: usuarioId }))

    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido cancelar: ' + (error as Error).message }
  }
}

// Issue #261: si está fusionada, deshace la cancelación también de la
// pareja en la misma transacción.
export async function deshacerCancelacionSesion(
  sesionId: string,
  motivo: string,
  contexto: ContextoEmailSesion,
  sesionParejaId?: string | null
): Promise<ResultadoSesion> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    await conTransaccion(async (client) => {
      await client.query('select deshacer_cancelacion_entrenamiento($1, $2)', [sesionId, motivo])
      if (sesionParejaId) {
        await client.query('select deshacer_cancelacion_entrenamiento($1, $2)', [sesionParejaId, motivo])
      }
    }, usuarioId)

    // Avisa al resto de entrenadores de que el hueco que se había dado por
    // libre ya no lo está — el entrenamiento finalmente sí se va a realizar.
    enSegundoPlano('notificarHuecoOcupado', () => notificarHuecoOcupado({ ...contexto, motivo, deshechoPorId: usuarioId }))

    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido deshacer: ' + (error as Error).message }
  }
}

// Issue #261: si está fusionada, finaliza también la pareja en la misma
// transacción — el entrenador solo tiene que "arrancar" una única sesión.
export async function finalizarSesion(
  sesionId: string,
  comentario: string | null = null,
  sesionParejaId?: string | null
): Promise<ResultadoSesion> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    let incidenciaId: string | null = null
    const resultado = await conTransaccion(async (client) => {
      if (!(await puedeEditarSesion(client, sesionId, usuarioId))) return 'sin-permiso' as const

      const ref = await referenciaDeSesion(client, sesionId)
      if (ref) {
        const sesionIds = [sesionId, ...(sesionParejaId ? [sesionParejaId] : [])]
        if ((await requiereChecklist(client, ref, { sesionIds })).requiere) return 'checklist' as const
      }

      await client.query("update sesiones set estado = 'finalizada', observaciones = $2 where id = $1", [
        sesionId,
        comentario,
      ])
      if (sesionParejaId) {
        await client.query("update sesiones set estado = 'finalizada', observaciones = $2 where id = $1", [
          sesionParejaId,
          comentario,
        ])
      }
      // Feature #267: los balones perdidos del entrenamiento abren la incidencia de material.
      incidenciaId = await sincronizarBalonesSesion(client, { sesionId, parejaId: sesionParejaId, origen: 'fin' })
      return 'ok' as const
    }, usuarioId)

    if (resultado === 'sin-permiso') return { ok: false, error: 'No tienes permiso sobre esta sesión' }
    if (resultado === 'checklist') {
      return { ok: false, error: 'Completa la checklist del pabellón para finalizar.', requiereChecklist: true }
    }
    avisarIncidenciasBalones([incidenciaId])
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido finalizar: ' + (error as Error).message }
  }
}
