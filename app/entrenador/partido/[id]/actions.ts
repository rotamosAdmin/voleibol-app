'use server'

import type { PoolClient } from 'pg'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { errorTemporadaCerrada } from '@/lib/db/comprobarTemporadaAbierta'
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
): Promise<{ autorizado: boolean; errorTemporada: string | null }> {
  const { rows } = await client.query<{
    es_admin: boolean
    entrenador_id: string | null
    es_local: boolean
    estado: string
    equipo_id: string
  }>(
    `select es_admin() as es_admin, p.entrenador_id, p.es_local, p.estado, e.equipo_id
       from partidos p
       join eventos e on e.id = p.evento_id
      where p.id = $1`,
    [partidoId]
  )
  const fila = rows[0]
  if (!fila) return { autorizado: false, errorTemporada: null }
  const puedeEditarPartido = fila.es_admin || fila.entrenador_id === usuarioId
  const autorizado = puedeEditarPartido && fila.es_local && fila.estado !== 'cancelado' && fila.estado !== 'aplazado'
  if (!autorizado) return { autorizado: false, errorTemporada: null }

  const errorTemporada = await errorTemporadaCerrada(client, fila.equipo_id)
  return { autorizado: !errorTemporada, errorTemporada }
}

export async function actualizarBalonesEntregados(partidoId: string, valor: number): Promise<ResultadoPartido> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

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
    const resultado = await conTransaccion(async (client) => {
      const { autorizado, errorTemporada } = await puedeEditarBalonesPartido(client, partidoId, usuarioId)
      if (!autorizado) return { autorizado: false as const, errorTemporada }

      await client.query('update partidos set todos_devueltos = $1, balones_no_devueltos = $2 where id = $3', [
        todosDevueltos,
        todosDevueltos ? 0 : balonesNoDevueltos,
        partidoId,
      ])
      return { autorizado: true as const, errorTemporada: null }
    }, usuarioId)

    if (!resultado.autorizado) return { ok: false, error: resultado.errorTemporada ?? 'No tienes permiso sobre este partido' }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido guardar: ' + (error as Error).message }
  }
}
