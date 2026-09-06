'use server'

import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { origenActual } from '@/lib/origenPeticion'

export type ResultadoEntrenadores = { ok: true } | { ok: false; error: string }

export async function actualizarNombreEntrenador(id: string, nombre: string): Promise<ResultadoEntrenadores> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } = await supabase.from('perfiles').update({ nombre: nombre.trim() }).eq('id', id)

  if (error) {
    return {
      ok: false,
      error:
        error.code === '23505'
          ? 'Ya existe otra persona con ese nombre. Elige uno distinto.'
          : 'No se ha podido guardar: ' + error.message,
    }
  }
  return { ok: true }
}

export async function alternarActivoEntrenador(id: string, activo: boolean): Promise<ResultadoEntrenadores> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } = await supabase.from('perfiles').update({ activo }).eq('id', id)

  if (error) return { ok: false, error: 'No se ha podido actualizar: ' + error.message }
  return { ok: true }
}

export async function enviarEnlaceRestablecerContrasena(email: string): Promise<ResultadoEntrenadores> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${await origenActual()}/restablecer-contrasena`,
  })

  if (error) return { ok: false, error: 'No se ha podido enviar el enlace: ' + error.message }
  return { ok: true }
}
