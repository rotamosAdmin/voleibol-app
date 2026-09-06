'use server'

import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { origenActual } from '@/lib/origenPeticion'
import { conTransaccion } from '@/lib/db/conTransaccion'

export type ResultadoEntrenadores = { ok: true } | { ok: false; error: string }

const ERROR_NO_ADMIN = 'Solo un administrador puede hacer esto.'

async function usuarioActual(): Promise<string | null> {
  const supabase = await crearClienteSupabaseServidor()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user?.id ?? null
}

export async function actualizarNombreEntrenador(id: string, nombre: string): Promise<ResultadoEntrenadores> {
  const usuarioId = await usuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      await client.query('update perfiles set nombre = $1 where id = $2', [nombre.trim(), id])
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    const pgError = error as { code?: string; message?: string }
    return {
      ok: false,
      error:
        pgError.code === '23505'
          ? 'Ya existe otra persona con ese nombre. Elige uno distinto.'
          : 'No se ha podido guardar: ' + pgError.message,
    }
  }
}

export async function alternarActivoEntrenador(id: string, activo: boolean): Promise<ResultadoEntrenadores> {
  const usuarioId = await usuarioActual()
  if (!usuarioId) return { ok: false, error: 'No autenticado' }

  try {
    const esAdmin = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
      if (!rows[0]?.es_admin) return false

      await client.query('update perfiles set activo = $1 where id = $2', [activo, id])
      return true
    }, usuarioId)

    if (!esAdmin) return { ok: false, error: ERROR_NO_ADMIN }
    return { ok: true }
  } catch (error) {
    return { ok: false, error: 'No se ha podido actualizar: ' + (error as Error).message }
  }
}

export async function enviarEnlaceRestablecerContrasena(email: string): Promise<ResultadoEntrenadores> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${await origenActual()}/restablecer-contrasena`,
  })

  if (error) return { ok: false, error: 'No se ha podido enviar el enlace: ' + error.message }
  return { ok: true }
}
