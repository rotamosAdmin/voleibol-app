import type { SupabaseClient } from '@supabase/supabase-js'
import { crearClienteSupabaseAdmin } from '@/lib/supabaseAdmin'

/**
 * Comprueba si el perfil de `userId` está desactivado y, si lo está, audita
 * el intento en `historial_intentos_acceso_bloqueado` (issue #8). `supabase`
 * debe ser un cliente con la sesión de ese propio usuario (RLS permite leer
 * el propio perfil); el insert de auditoría usa la service role key porque
 * la tabla no tiene policy de INSERT para el cliente.
 */
export async function comprobarBloqueoTrasLogin(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const { data: perfil } = await supabase.from('perfiles').select('email, activo').eq('id', userId).single()

  if (!perfil || perfil.activo) return false

  const supabaseAdmin = crearClienteSupabaseAdmin()
  await supabaseAdmin.from('historial_intentos_acceso_bloqueado').insert({
    email: perfil.email,
    perfil_id: userId,
    tipo: 'login',
  })

  return true
}

/**
 * Igual que comprobarBloqueoTrasLogin(), pero sin auditar — usada por
 * restablecer-contraseña, donde un enlace sin usar de un perfil ya
 * desactivado no debe permitir fijar contraseña nueva (issue #8), pero no
 * hay ningún "intento" que registrar (no se ha intentado autenticar con
 * credenciales).
 */
export async function perfilEstaBloqueado(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const { data: perfil } = await supabase.from('perfiles').select('activo').eq('id', userId).single()
  return !!perfil && !perfil.activo
}

/**
 * Comprueba, solo a partir de un email (sin sesión todavía — la llama
 * recuperar-contraseña antes de resetPasswordForEmail), si el perfil
 * correspondiente está desactivado, y audita el intento si lo está. Usa
 * service role key porque RLS no deja consultar el perfil de otra persona
 * por email.
 */
export async function comprobarAccesoBloqueadoPorEmail(email: string): Promise<boolean> {
  const trimmed = email.trim()
  if (!trimmed) return false

  const supabaseAdmin = crearClienteSupabaseAdmin()

  const { data: perfil } = await supabaseAdmin
    .from('perfiles')
    .select('id, activo')
    .ilike('email', trimmed)
    .maybeSingle()

  if (!perfil || perfil.activo) return false

  await supabaseAdmin.from('historial_intentos_acceso_bloqueado').insert({
    email: trimmed,
    perfil_id: perfil.id,
    tipo: 'recuperacion_contrasena',
  })

  return true
}
