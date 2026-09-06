'use server'

import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { mensajeErrorBorrado } from '@/lib/erroresSupabase'

export type ResultadoEquipos = { ok: true } | { ok: false; error: string }

export async function crearEquipo(
  nombre: string,
  tipoLiga: string,
  categoria: string,
  genero: string
): Promise<ResultadoEquipos> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } = await supabase.from('equipos').insert({
    nombre: nombre.trim(),
    tipo_liga: tipoLiga,
    categoria,
    genero,
  })

  if (error) {
    return {
      ok: false,
      error:
        error.code === '23505'
          ? 'Ya existe un equipo con ese nombre. Elige uno distinto.'
          : 'No se ha podido crear el equipo: ' + error.message,
    }
  }
  return { ok: true }
}

export async function actualizarEquipo(
  id: string,
  nombre: string,
  tipoLiga: string,
  categoria: string,
  genero: string
): Promise<ResultadoEquipos> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } = await supabase
    .from('equipos')
    .update({ nombre: nombre.trim(), tipo_liga: tipoLiga, categoria, genero })
    .eq('id', id)

  if (error) {
    return {
      ok: false,
      error:
        error.code === '23505'
          ? 'Ya existe otro equipo con ese nombre. Elige uno distinto.'
          : 'No se ha podido guardar: ' + error.message,
    }
  }
  return { ok: true }
}

export async function borrarEquipo(id: string, nombre: string): Promise<ResultadoEquipos> {
  const supabase = await crearClienteSupabaseServidor()

  const { error } = await supabase.from('equipos').delete().eq('id', id)

  if (error) return { ok: false, error: mensajeErrorBorrado(error, nombre) }
  return { ok: true }
}
