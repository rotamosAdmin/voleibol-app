'use server'

import { refresh } from 'next/cache'
import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { notificarConflictoResuelto } from '@/lib/notificarIncidencia'
import { notificarHuecoLiberado, notificarHuecoOcupado } from '@/lib/notificarSesion'
import { enSegundoPlano } from '@/lib/segundoPlano'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { ocurrenciaPareja, type OcurrenciaHorario } from '@/lib/db/fusionHorarios'
import { ERROR_SESION_CADUCADA, errorDeAccion } from '@/lib/actions/erroresBD'

export type ResultadoCuadrante = { ok: true } | { ok: false; error: string }

export type ObjetivoCancelacion = OcurrenciaHorario

export type ContextoEmailCuadrante = {
  equipoNombre: string
  pabellonNombre: string | null
  canchaNombre: string | null
  fechaHora: string
  duracionMinutos: number | null
}

// Issue #261: la otra pista de un entrenamiento fusionado (issue #259) se
// cancela/deshace a la vez que el objetivo, en la misma transacción, porque
// las dos son un único entrenamiento. La pareja se calcula en el servidor
// (`ocurrenciaPareja`), nunca la manda el cliente (techdebt #893).
async function cancelarObjetivo(
  client: PoolClient,
  objetivo: ObjetivoCancelacion,
  motivo: string
): Promise<{ incidencia_id: string }[]> {
  if (objetivo.modo === 'sesion') {
    const { rows } = await client.query<{ incidencia_id: string }>(
      'select * from cancelar_entrenamiento($1, $2)',
      [objetivo.sesionId, motivo]
    )
    return rows
  }
  await client.query('select cancelar_ocurrencia_horario($1, $2, $3)', [objetivo.horarioId, objetivo.fecha, motivo])
  return []
}

export async function cancelarCuadrante(
  objetivo: ObjetivoCancelacion,
  motivo: string,
  contexto: ContextoEmailCuadrante
): Promise<ResultadoCuadrante> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }

  try {
    // cancelar_entrenamiento()/cancelar_ocurrencia_horario() son SECURITY
    // DEFINER y ya comprueban permisos internamente (raise exception si no
    // los tiene) — basta con invocarlas dentro de la misma transacción que
    // fija app.current_user_id, sin duplicar el chequeo aquí (mismo patrón
    // que borrarEntrenamientoPuntual, techdebt #152).
    const incidenciasResueltas = await conTransaccion(async (client) => {
      const objetivoPareja = await ocurrenciaPareja(client, objetivo)
      const rows = await cancelarObjetivo(client, objetivo, motivo)
      if (objetivoPareja) {
        rows.push(...(await cancelarObjetivo(client, objetivoPareja, motivo)))
      }
      return rows
    }, usuarioId)

    // Si al cancelar se ha resuelto algún conflicto de horario, avisa al
    // gestor de material de que ya no hace falta que se preocupe por ello
    // (solo aplica al modo 'sesion' — cancelar_ocurrencia_horario no
    // devuelve incidencias porque una ocurrencia futura sin materializar no
    // puede tener ninguna abierta todavía). Ya en el servidor, se llama
    // directamente a las funciones de lib/notificarIncidencia.ts en vez de
    // hacer fetch a sus rutas API.
    for (const fila of incidenciasResueltas) {
      enSegundoPlano('notificarConflictoResuelto', () => notificarConflictoResuelto(fila.incidencia_id))
    }

    // Avisa al resto de entrenadores de que ha quedado libre un hueco de
    // cancha — puramente informativo, quien quiera aprovecharlo tiene que
    // crear su propio entrenamiento puntual a mano (ver issue #4).
    enSegundoPlano('notificarHuecoLiberado', () => notificarHuecoLiberado({ ...contexto, motivo, canceladoPorId: usuarioId }))

    refresh()
    return { ok: true }
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido cancelar')
  }
}

async function deshacerObjetivo(client: PoolClient, objetivo: ObjetivoCancelacion, motivo: string): Promise<void> {
  if (objetivo.modo === 'sesion') {
    await client.query('select deshacer_cancelacion_entrenamiento($1, $2)', [objetivo.sesionId, motivo])
  } else {
    await client.query('select deshacer_cancelacion_ocurrencia($1, $2, $3)', [objetivo.horarioId, objetivo.fecha, motivo])
  }
}

export async function deshacerCancelacionCuadrante(
  objetivo: ObjetivoCancelacion,
  motivo: string,
  contexto: ContextoEmailCuadrante
): Promise<ResultadoCuadrante> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }

  try {
    // Mismo criterio que cancelarCuadrante(): deshacer_cancelacion_entrenamiento()/
    // deshacer_cancelacion_ocurrencia() son SECURITY DEFINER y ya comprueban
    // permisos internamente.
    await conTransaccion(async (client) => {
      const objetivoPareja = await ocurrenciaPareja(client, objetivo)
      await deshacerObjetivo(client, objetivo, motivo)
      if (objetivoPareja) {
        await deshacerObjetivo(client, objetivoPareja, motivo)
      }
    }, usuarioId)

    // Avisa al resto de entrenadores de que el hueco que se había dado por
    // libre ya no lo está — el entrenamiento finalmente sí se va a realizar.
    enSegundoPlano('notificarHuecoOcupado', () => notificarHuecoOcupado({ ...contexto, motivo, deshechoPorId: usuarioId }))

    refresh()
    return { ok: true }
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido deshacer')
  }
}
