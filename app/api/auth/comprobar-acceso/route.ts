import { NextResponse } from 'next/server'
import { crearClienteSupabaseAdmin } from '@/lib/supabaseAdmin'

// Ruta pública (sin autenticación): la llama /recuperar-contrasena ANTES de
// disparar resetPasswordForEmail, para decidir si procede enviar el correo.
// Usa la service role key porque en ese punto quien pregunta no tiene
// sesión, y la RLS de perfiles no deja consultar el perfil de otra persona
// por email (issue #8 — decisión explícita de Oiane: ruta API con service
// role en vez de una función SQL SECURITY DEFINER nueva).
export async function POST(peticion: Request) {
  const { email } = await peticion.json()

  if (!email?.trim()) {
    return NextResponse.json({ bloqueado: false })
  }

  const supabaseAdmin = crearClienteSupabaseAdmin()

  const { data: perfil } = await supabaseAdmin
    .from('perfiles')
    .select('id, activo')
    .ilike('email', email.trim())
    .maybeSingle()

  // Perfil inexistente o activo: se comporta igual que hoy, sin registrar nada.
  if (!perfil || perfil.activo) {
    return NextResponse.json({ bloqueado: false })
  }

  await supabaseAdmin.from('historial_intentos_acceso_bloqueado').insert({
    email: email.trim(),
    perfil_id: perfil.id,
    tipo: 'recuperacion_contrasena',
  })

  return NextResponse.json({ bloqueado: true })
}
