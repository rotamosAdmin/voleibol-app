'use server'

import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'

export type ResultadoIncidencias = { ok: true } | { ok: false; error: string }

export async function actualizarEstadoIncidencia(id: string, nuevoEstado: string): Promise<ResultadoIncidencias> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } = await supabase.from('incidencias').update({ estado: nuevoEstado }).eq('id', id)

  if (error) return { ok: false, error: 'No se ha podido actualizar: ' + error.message }
  return { ok: true }
}
