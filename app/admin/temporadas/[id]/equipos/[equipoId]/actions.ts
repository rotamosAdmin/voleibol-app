'use server'

import { refresh } from 'next/cache'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { errorTemporadaCerrada } from '@/lib/db/comprobarTemporadaAbierta'
import { conflictosPartidoDeEstaTransaccion, notificarConflictosPartido } from '@/lib/partidos/conflictosPartido'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { ERROR_NO_ADMIN, type ResultadoEquipoFicha, avisarIncidenciasResueltas } from './fichaEquipoComun'
import { ErrorDeNegocio, ERROR_SESION_CADUCADA, errorDeAccion } from '@/lib/actions/erroresBD'

export async function actualizarEntrenadoresEquipo(
  equipoId: string,
  principal: string,
  segundo: string
): Promise<ResultadoEquipoFicha> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }

  try {
    const conflictos = await conTransaccion(async (client) => {
      if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return null

      const errorTemporada = await errorTemporadaCerrada(client, equipoId)
      if (errorTemporada) throw new ErrorDeNegocio(errorTemporada)

      // Feature #587: cambiar el principal mueve sus partidos futuros sin
      // reasignar al nuevo (trigger en equipos), lo que puede abrir o
      // resolver solapes de partidos — se recogen para avisar por email.
      await client.query(
        'update equipos set entrenador_principal_id = $1, entrenador_secundario_id = $2 where id = $3',
        [principal || null, segundo || null, equipoId]
      )
      return conflictosPartidoDeEstaTransaccion(client)
    }, usuarioId)

    if (!conflictos) return { ok: false, error: ERROR_NO_ADMIN }
    notificarConflictosPartido(conflictos)
    refresh()
    return { ok: true }
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido guardar')
  }
}

export async function borrarEntrenamientoPuntual(sesionId: string): Promise<ResultadoEquipoFicha> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }

  try {
    // borrar_entrenamiento_puntual() es SECURITY DEFINER y ya comprueba
    // es_admin() internamente (raise exception si no) — basta con
    // invocarla dentro de la misma transacción que fija app.current_user_id,
    // sin duplicar el chequeo aquí (techdebt #152).
    const incidenciasResueltas = await conTransaccion(async (client) => {
      const { rows: sesionRows } = await client.query<{ equipo_id: string }>(
        `select e.equipo_id
           from sesiones s
           join eventos e on e.id = s.evento_id
          where s.id = $1`,
        [sesionId]
      )
      if (sesionRows[0]) {
        const errorTemporada = await errorTemporadaCerrada(client, sesionRows[0].equipo_id)
        if (errorTemporada) throw new ErrorDeNegocio(errorTemporada)
      }

      const { rows } = await client.query<{ incidencia_id: string }>(
        'select * from borrar_entrenamiento_puntual($1)',
        [sesionId]
      )
      return rows
    }, usuarioId)

    // Si alguna otra sesión de la misma cancha tenía un aviso de conflicto
    // precisamente contra esta, la RPC ya lo ha resuelto — avisa por email de
    // que ya no hay conflicto, igual que al cancelar o borrar un horario. Ya
    // en el servidor, se llama directamente a notificarConflictoResuelto() en
    // vez de hacer fetch a /api/notificar-conflicto-resuelto.
    await avisarIncidenciasResueltas(incidenciasResueltas)
    refresh()
    return { ok: true }
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido borrar')
  }
}
