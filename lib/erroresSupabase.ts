import type { PostgrestError } from '@supabase/supabase-js'

/**
 * Postgres devuelve el código 23503 cuando un borrado viola una restricción
 * de clave foránea (ON DELETE RESTRICT). Lo traducimos a un mensaje que
 * cualquiera pueda entender, sin tecnicismos.
 */
export function mensajeErrorBorrado(error: PostgrestError, elemento: string): string {
  if (error.code === '23503') {
    return `No se puede borrar "${elemento}" porque todavía tiene entrenamientos, partidos u horarios asociados. Elimina primero esos elementos.`
  }
  return `No se ha podido borrar: ${error.message}`
}
