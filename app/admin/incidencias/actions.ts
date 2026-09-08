'use server'

import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'

export type ResultadoIncidencias = { ok: true } | { ok: false; error: string }

export async function actualizarEstadoIncidencia(id: string, nuevoEstado: string): Promise<ResultadoIncidencias> {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      await client.query('update incidencias set estado = $1 where id = $2', [nuevoEstado, id])
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: 'Solo un administrador puede hacer esto.' }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido actualizar: ' + (error as Error).message }
  }
}
