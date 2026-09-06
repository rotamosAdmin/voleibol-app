'use server'

import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { mensajeErrorBorrado } from '@/lib/erroresSupabase'

export type ResultadoPabellones = { ok: true } | { ok: false; error: string }

type CanchaNueva = { nombre: string; balonesV4000: number; balonesV5000: number }

export async function crearPabellon(
  nombre: string,
  direccion: string,
  canchas: CanchaNueva[]
): Promise<ResultadoPabellones> {
  const supabase = await crearClienteSupabaseServidor()

  const { data: pabellon, error: errorPabellon } = await supabase
    .from('pabellones')
    .insert({ nombre: nombre.trim(), direccion: direccion.trim() || null })
    .select('id')
    .single()

  if (errorPabellon || !pabellon) {
    return { ok: false, error: 'No se ha podido crear el pabellón: ' + errorPabellon?.message }
  }

  const canchasACrear = canchas.map((c) => ({
    pabellon_id: pabellon.id,
    nombre: c.nombre,
    balones_v4000: c.balonesV4000,
    balones_v5000: c.balonesV5000,
  }))

  const { error: errorCanchas } = await supabase.from('canchas').insert(canchasACrear)

  if (errorCanchas) {
    return {
      ok: false,
      error: 'El pabellón se creó, pero hubo un problema creando las canchas: ' + errorCanchas.message,
    }
  }

  return { ok: true }
}

export async function actualizarPabellon(
  id: string,
  nombre: string,
  direccion: string
): Promise<ResultadoPabellones> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } = await supabase
    .from('pabellones')
    .update({ nombre: nombre.trim(), direccion: direccion.trim() || null })
    .eq('id', id)

  if (error) return { ok: false, error: 'No se ha podido guardar: ' + error.message }
  return { ok: true }
}

export async function borrarPabellon(id: string, nombre: string): Promise<ResultadoPabellones> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } = await supabase.from('pabellones').delete().eq('id', id)

  if (error) return { ok: false, error: mensajeErrorBorrado(error, nombre) }
  return { ok: true }
}

export async function actualizarCancha(
  id: string,
  nombre: string,
  balonesV4000: number,
  balonesV5000: number
): Promise<ResultadoPabellones> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } = await supabase
    .from('canchas')
    .update({ nombre: nombre.trim(), balones_v4000: balonesV4000, balones_v5000: balonesV5000 })
    .eq('id', id)

  if (error) return { ok: false, error: 'Error al guardar: ' + error.message }
  return { ok: true }
}

export async function borrarCancha(id: string, nombre: string): Promise<ResultadoPabellones> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } = await supabase.from('canchas').delete().eq('id', id)

  if (error) return { ok: false, error: mensajeErrorBorrado(error, nombre) }
  return { ok: true }
}

export async function crearCancha(
  pabellonId: string,
  nombre: string,
  balonesV4000: number,
  balonesV5000: number
): Promise<ResultadoPabellones> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } = await supabase.from('canchas').insert({
    pabellon_id: pabellonId,
    nombre: nombre.trim(),
    balones_v4000: balonesV4000,
    balones_v5000: balonesV5000,
  })

  if (error) return { ok: false, error: 'No se ha podido añadir: ' + error.message }
  return { ok: true }
}
