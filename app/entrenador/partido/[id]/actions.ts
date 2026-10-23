'use server'

import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { errorTemporadaCerrada } from '@/lib/db/comprobarTemporadaAbierta'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { ERROR_CONTADOR_BALONES, esContadorBalonesValido } from '@/lib/pabellones/tiposBalon'
import { avisarIncidenciasBalones, sincronizarBalonesPartido } from '@/lib/pabellones/incidenciasBalones'
import { conflictosPartidoDeEstaTransaccion, notificarConflictosPartido } from '@/lib/partidos/conflictosPartido'
import { ERROR_SESION_CADUCADA, errorDeAccion } from '@/lib/actions/erroresBD'

export type ResultadoPartido = { ok: true } | { ok: false; error: string }

// Replica la policy "Entrenador actualiza su partido o admin todos" — la
// conexión pg no pasa por PostgREST, así que un UPDATE directo sobre
// partidos no hereda RLS gratis (mismo criterio que puedeEditarSesion en
// app/entrenador/sesion/[id]/actions.ts, techdebt #171). Feature #587: los
// balones los edita solo quien lleva el partido ahora mismo
// (coalesce(entrenador_real_id, entrenador_id)) o el admin, igual que en
// las sesiones (entrenador_real_id). Los balones (issue #347) solo tienen
// sentido con `es_local = true` (docs/DATABASE.md: balones del club, un
// visitante no los gestiona) y mientras el partido siga teniendo lugar (no
// cancelado/aplazado).
async function puedeEditarBalonesPartido(
  client: PoolClient,
  partidoId: string,
  usuarioId: string
): Promise<{ autorizado: boolean; errorTemporada: string | null }> {
  const { rows } = await client.query<{
    es_admin: boolean
    responsable_id: string | null
    es_local: boolean
    estado: string
    equipo_id: string
  }>(
    `select es_admin() as es_admin, coalesce(p.entrenador_real_id, p.entrenador_id) as responsable_id,
            p.es_local, p.estado, e.equipo_id
       from partidos p
       join eventos e on e.id = p.evento_id
      where p.id = $1`,
    [partidoId]
  )
  const fila = rows[0]
  if (!fila) return { autorizado: false, errorTemporada: null }
  // Quien lo lleva debe seguir teniendo el permiso de entrenador (techdebt #893).
  const puedeEditarPartido =
    fila.es_admin || (fila.responsable_id === usuarioId && (await comprobarPermiso(client, 'accederEntrenador')))
  const autorizado = puedeEditarPartido && fila.es_local && fila.estado !== 'cancelado' && fila.estado !== 'aplazado'
  if (!autorizado) return { autorizado: false, errorTemporada: null }

  const errorTemporada = await errorTemporadaCerrada(client, fila.equipo_id)
  return { autorizado: !errorTemporada, errorTemporada }
}

export async function actualizarBalonesEntregados(partidoId: string, valor: number): Promise<ResultadoPartido> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }
  if (!esContadorBalonesValido(valor)) return { ok: false, error: ERROR_CONTADOR_BALONES }

  try {
    const resultado = await conTransaccion(async (client) => {
      const { autorizado, errorTemporada } = await puedeEditarBalonesPartido(client, partidoId, usuarioId)
      if (!autorizado) return { autorizado: false as const, errorTemporada }

      await client.query('update partidos set balones_entregados = $1 where id = $2', [valor, partidoId])
      return { autorizado: true as const, errorTemporada: null }
    }, usuarioId)

    if (!resultado.autorizado) return { ok: false, error: resultado.errorTemporada ?? 'No tienes permiso sobre este partido' }
    return { ok: true }
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido guardar')
  }
}

// `todosDevueltos = true` limpia siempre `balones_no_devueltos` a 0 — evita
// dejar un número residual guardado que no se corresponde con el estado
// actual del checkbox si se vuelve a marcar "todos devueltos" tras haber
// contado alguno como no devuelto.
export async function actualizarDevolucionBalones(
  partidoId: string,
  todosDevueltos: boolean,
  balonesNoDevueltos: number
): Promise<ResultadoPartido> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }
  if (typeof todosDevueltos !== 'boolean' || (!todosDevueltos && !esContadorBalonesValido(balonesNoDevueltos))) {
    return { ok: false, error: ERROR_CONTADOR_BALONES }
  }

  try {
    let incidenciaId: string | null = null
    const resultado = await conTransaccion(async (client) => {
      const { autorizado, errorTemporada } = await puedeEditarBalonesPartido(client, partidoId, usuarioId)
      if (!autorizado) return { autorizado: false as const, errorTemporada }

      // Feature #587: si "Balones entregados" no se ha tocado todavía, se
      // fija a la vez el valor por defecto que se estaba mostrando (total
      // del pabellón), para que la devolución se registre contra él.
      await client.query(
        `update partidos p
            set todos_devueltos = $1,
                balones_no_devueltos = $2,
                balones_entregados = coalesce(
                  p.balones_entregados,
                  (select balones_disponibles_pabellon(ca.pabellon_id, p.tipo_balon)
                     from eventos e
                     join canchas ca on ca.id = e.cancha_id
                    where e.id = p.evento_id)
                )
          where p.id = $3`,
        [todosDevueltos, todosDevueltos ? 0 : balonesNoDevueltos, partidoId]
      )
      // Feature #267: la incidencia de balones se abre al cerrar el material
      // (cerrarPartidoMaterial); si ya está cerrado, una corrección la actualiza.
      const { rows: cierre } = await client.query<{ cerrado: boolean }>(
        'select cierre_material_en is not null as cerrado from partidos where id = $1',
        [partidoId]
      )
      if (cierre[0]?.cerrado) incidenciaId = await sincronizarBalonesPartido(client, partidoId)
      return { autorizado: true as const, errorTemporada: null }
    }, usuarioId)

    if (!resultado.autorizado) return { ok: false, error: resultado.errorTemporada ?? 'No tienes permiso sobre este partido' }
    avisarIncidenciasBalones([incidenciaId])
    return { ok: true }
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido guardar')
  }
}

// Feature #587: mismo comportamiento que reasignarSesion() — permisos y
// auditoría en reasignar_partido() (SECURITY DEFINER). Pasar el entrenador
// asignado (o null) deshace la reasignación. Los solapes de partidos del
// entrenador saliente y entrante los recalcula el trigger de partidos; aquí
// solo se recogen para avisar por email.
export async function reasignarPartido(partidoId: string, nuevoEntrenadorId: string | null): Promise<ResultadoPartido> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: ERROR_SESION_CADUCADA }

  try {
    const conflictos = await conTransaccion(async (client) => {
      await client.query('select reasignar_partido($1, $2)', [partidoId, nuevoEntrenadorId])
      return conflictosPartidoDeEstaTransaccion(client)
    }, usuarioId)

    notificarConflictosPartido(conflictos)
    return { ok: true }
  } catch (error) {
    return errorDeAccion(error, 'No se ha podido reasignar')
  }
}
