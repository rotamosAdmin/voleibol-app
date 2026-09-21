'use server'

import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'

export type ResultadoPartido = { ok: true } | { ok: false; error: string }

// Replica la policy "Entrenador actualiza su partido o admin todos"
// (entrenador_id = app_current_user_id() OR es_admin()) — la conexión pg no
// pasa por PostgREST, así que un UPDATE directo sobre partidos no hereda RLS
// gratis (mismo criterio que puedeEditarSesion en
// app/entrenador/sesion/[id]/actions.ts, techdebt #171). Los balones
// (issue #347) solo tienen sentido con `es_local = true` (docs/DATABASE.md:
// balones del club, un visitante no los gestiona) y mientras el partido siga
// teniendo lugar (no cancelado/aplazado).
async function puedeEditarBalonesPartido(
  client: PoolClient,
  partidoId: string,
  usuarioId: string
): Promise<boolean> {
  const { rows } = await client.query<{
    es_admin: boolean
    entrenador_id: string | null
    es_local: boolean
    estado: string
  }>('select es_admin() as es_admin, entrenador_id, es_local, estado from partidos where id = $1', [partidoId])
  const fila = rows[0]
  if (!fila) return false
  const puedeEditarPartido = fila.es_admin || fila.entrenador_id === usuarioId
  return puedeEditarPartido && fila.es_local && fila.estado !== 'cancelado' && fila.estado !== 'aplazado'
}

export async function actualizarBalonesEntregados(partidoId: string, valor: number): Promise<ResultadoPartido> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const autorizado = await conTransaccion(async (client) => {
      if (!(await puedeEditarBalonesPartido(client, partidoId, usuarioId))) return false

      await client.query('update partidos set balones_entregados = $1 where id = $2', [valor, partidoId])
      return true
    }, usuarioId)

    if (!autorizado) return { ok: false, error: 'No tienes permiso sobre este partido' }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido guardar: ' + (error as Error).message }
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
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const autorizado = await conTransaccion(async (client) => {
      if (!(await puedeEditarBalonesPartido(client, partidoId, usuarioId))) return false

      await client.query('update partidos set todos_devueltos = $1, balones_no_devueltos = $2 where id = $3', [
        todosDevueltos,
        todosDevueltos ? 0 : balonesNoDevueltos,
        partidoId,
      ])
      return true
    }, usuarioId)

    if (!autorizado) return { ok: false, error: 'No tienes permiso sobre este partido' }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido guardar: ' + (error as Error).message }
  }
}
