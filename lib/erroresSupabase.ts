import { traducirErrorBD } from '@/lib/actions/erroresBD'

/**
 * Postgres devuelve el código 23503 cuando un borrado viola una restricción
 * de clave foránea (ON DELETE RESTRICT). Lo traducimos a un mensaje que
 * cualquiera pueda entender, sin tecnicismos. Tipo estructural en vez de
 * `PostgrestError` de supabase-js: desde la techdebt #152 también recibe
 * errores del driver `pg` (mismo shape `{code, message}`, tipo distinto).
 */
export function mensajeErrorBorrado(error: { code?: string; message: string }, elemento: string): string {
  if (error.code === '23503') {
    return `No se puede borrar "${elemento}" porque todavía tiene entrenamientos, partidos u horarios asociados. Elimina primero esos elementos.`
  }
  return traducirErrorBD(error, 'No se ha podido borrar. Inténtalo de nuevo.')
}
