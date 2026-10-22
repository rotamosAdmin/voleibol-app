'use server'

import { refresh } from 'next/cache'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { notificarConflictoResuelto } from '@/lib/notificarIncidencia'
import { notificarHuecoLiberado, notificarHuecoOcupado } from '@/lib/notificarSesion'
import { enSegundoPlano } from '@/lib/segundoPlano'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { referenciaDeSesion, requiereChecklist } from '@/lib/pabellones/cierrePabellon'
import { avisarIncidenciasBalones, sincronizarBalonesAlCerrar } from '@/lib/pabellones/incidenciasBalones'
import { ERROR_CONTADOR_BALONES, esContadorBalonesValido } from '@/lib/pabellones/tiposBalon'
import { puedeEditarSesion } from '@/lib/entrenador/puedeEditarSesion'
import { idSesionPareja } from '@/lib/db/fusionHorarios'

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

// Issue #261: el delta (+1/-1) de balones se aplica solo a `sesionId` (la
// sesión "principal" de la pantalla) — el total mostrado en pantalla es la
// suma de las dos filas subyacentes, calculado en page.tsx en cada carga;
// no hace falta escribir nada en la pareja porque su propio valor no ha
// cambiado.
// Bugfix #887: solo guarda el recuento. La incidencia de lo que faltaba al
// iniciar (feature #267) se abre al cerrar el entrenamiento
// (`sincronizarBalonesAlCerrar`), no en cada pulsación.
export async function actualizarBalonesRecibidos(
  sesionId: string,
  valor: number,
  marcarEnCurso: boolean
): Promise<ResultadoSesion> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }
  if (!esContadorBalonesValido(valor)) return { ok: false, error: ERROR_CONTADOR_BALONES }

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
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }
  if (!esContadorBalonesValido(valor)) return { ok: false, error: ERROR_CONTADOR_BALONES }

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
// La pareja se calcula en el servidor, nunca la manda el cliente (techdebt
// #893) — igual en cancelar, deshacer y finalizar.
export async function reasignarSesion(sesionId: string, nuevoEntrenadorId: string | null): Promise<ResultadoSesion> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    await conTransaccion(async (client) => {
      const sesionParejaId = await idSesionPareja(client, sesionId)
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
  contexto: ContextoEmailSesion
): Promise<ResultadoSesion> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    // cancelar_entrenamiento() es SECURITY DEFINER y ya comprueba permisos
    // internamente — mismo patrón que cancelarCuadrante(), techdebt #155.
    const incidenciasResueltas = await conTransaccion(async (client) => {
      const sesionParejaId = await idSesionPareja(client, sesionId)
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
  contexto: ContextoEmailSesion
): Promise<ResultadoSesion> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    await conTransaccion(async (client) => {
      const sesionParejaId = await idSesionPareja(client, sesionId)
      await client.query('select deshacer_cancelacion_entrenamiento($1, $2)', [sesionId, motivo])
      if (sesionParejaId) {
        await client.query('select deshacer_cancelacion_entrenamiento($1, $2)', [sesionParejaId, motivo])
      }
    }, usuarioId)

    // Avisa al resto de entrenadores de que el hueco que se había dado por
    // libre ya no lo está — el entrenamiento finalmente sí se va a realizar.
    enSegundoPlano('notificarHuecoOcupado', () => notificarHuecoOcupado({ ...contexto, motivo, deshechoPorId: usuarioId }))

    refresh()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido deshacer: ' + (error as Error).message }
  }
}

// Issue #261: si está fusionada, finaliza también la pareja en la misma
// transacción — el entrenador solo tiene que "arrancar" una única sesión.
export async function finalizarSesion(sesionId: string, comentario: string | null = null): Promise<ResultadoSesion> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    let incidenciaIds: Array<string | null> = []
    const resultado = await conTransaccion(async (client) => {
      if (!(await puedeEditarSesion(client, sesionId, usuarioId))) return 'sin-permiso' as const
      const sesionParejaId = await idSesionPareja(client, sesionId)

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
      // Feature #267: lo que faltaba al iniciar y lo perdido abren la incidencia de material.
      incidenciaIds = await sincronizarBalonesAlCerrar(client, { sesionId, parejaId: sesionParejaId })
      return 'ok' as const
    }, usuarioId)

    if (resultado === 'sin-permiso') return { ok: false, error: 'No tienes permiso sobre esta sesión' }
    if (resultado === 'checklist') {
      return { ok: false, error: 'Completa la checklist del pabellón para finalizar.', requiereChecklist: true }
    }
    avisarIncidenciasBalones(incidenciaIds)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido finalizar: ' + (error as Error).message }
  }
}
